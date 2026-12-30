import { compareCodePoints } from '../data/compare-code-points.js';
import type { NodeId } from '../data/graph.js';
import type { LayoutKind } from '../types.js';
import type { Point } from '../view/types.js';

export interface LayoutNode {
  readonly id: NodeId;
  /** Null when the node has none. */
  readonly group: string | null;
  /** As the application gives it; null when it gives none. */
  readonly level: number | null;
  /** Half the width of the node. */
  readonly radius: number;
  /** The radius of the disc it takes, clearance included. */
  readonly reach: number;
}

export interface LayoutLink {
  readonly source: NodeId;
  readonly target: NodeId;
}

export interface LayoutOptions {
  readonly focusRoot: NodeId | null;
  readonly linkDistance: number;
  /** The least length of line between the outlines of two linked nodes. */
  readonly minLinkLength: number;
}

/** Where a layout pulls a node; the forces keep nodes with one target apart. */
export type LayoutTarget =
  | { readonly kind: 'row'; readonly y: number }
  /** Around the origin. */
  | { readonly kind: 'ring'; readonly r: number }
  | { readonly kind: 'point'; readonly x: number; readonly y: number };

/** The radius of a cluster over that of the discs of its nodes. */
const CLUSTER_SPREAD = 1.5;
const ORIGIN: Point = { x: 0, y: 0 };

/** What the links between shown, different nodes say about one node. */
interface Linked {
  readonly id: NodeId;
  /** The place among the nodes. */
  readonly index: number;
  /** One entry per link, in either direction. */
  readonly neighbours: Linked[];
  outgoing: number;
}

/**
 * The level of every node, without a gap from 0. When a node gives one, it is
 * the place of what it gives among all that is given, and that after the last
 * for a node that gives none. Else it is how many links away the nearest root
 * is; a link to a node that is not among the nodes, or from a node to itself,
 * does not count.
 */
export function layoutLevels(
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[],
  focusRoot: NodeId | null,
): ReadonlyMap<NodeId, number> {
  const given = [...new Set(nodes.flatMap(({ level }) => level ?? []))].sort(
    (a, b) => a - b,
  );
  if (given.length > 0) {
    const places = new Map(given.map((level, place) => [level, place]));
    return new Map(
      nodes.map(({ id, level }) => [
        id,
        (level === null ? undefined : places.get(level)) ?? given.length,
      ]),
    );
  }

  const linked = linkNodes(nodes, links);
  const reached = new Map<Linked, number>();
  for (const part of connectedParts(linked)) {
    for (const root of rootsOf(part, focusRoot)) reached.set(root, 0);
  }
  // A map also visits the entries added on the way, so the nodes are reached
  // level by level from all roots at once.
  let deepest = -1;
  for (const [node, level] of reached) {
    deepest = level;
    for (const neighbour of node.neighbours) {
      if (!reached.has(neighbour)) reached.set(neighbour, level + 1);
    }
  }
  return new Map(
    linked.map((node) => [node.id, reached.get(node) ?? deepest + 1]),
  );
}

/** The target of every node; none in the force layout. */
export function layoutTargets(
  layout: LayoutKind,
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[],
  { focusRoot, linkDistance, minLinkLength }: LayoutOptions,
): ReadonlyMap<NodeId, LayoutTarget> {
  switch (layout) {
    case 'force':
      return new Map();
    case 'layered':
      return rowTargets(
        nodes,
        layoutLevels(nodes, links, focusRoot),
        linkDistance,
        minLinkLength,
      );
    case 'radial':
      return ringTargets(
        nodes,
        layoutLevels(nodes, links, focusRoot),
        linkDistance,
        minLinkLength,
      );
    case 'grouped':
      return clusterTargets(nodes, linkDistance);
  }
}

function linkNodes(
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[],
): readonly Linked[] {
  const linked = new Map<NodeId, Linked>(
    nodes.map(({ id }, index) => [
      id,
      { id, index, neighbours: [], outgoing: 0 },
    ]),
  );
  for (const { source, target } of links) {
    const from = linked.get(source);
    const to = linked.get(target);
    if (from === undefined || to === undefined || from === to) continue;
    from.neighbours.push(to);
    from.outgoing += 1;
    to.neighbours.push(from);
  }
  return [...linked.values()];
}

/** The parts that hang together, whatever the direction of the links. */
function connectedParts(nodes: readonly Linked[]): readonly Linked[][] {
  const seen = new Set<Linked>();
  const parts: Linked[][] = [];
  for (const start of nodes) {
    if (seen.has(start)) continue;
    seen.add(start);
    const part = [start];
    // The loop also visits the nodes it adds.
    for (const node of part) {
      for (const neighbour of node.neighbours) {
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        part.push(neighbour);
      }
    }
    parts.push(part);
  }
  return parts;
}

/** The nodes of a connected part that are on level 0. */
function rootsOf(
  part: readonly Linked[],
  focusRoot: NodeId | null,
): readonly Linked[] {
  const focused = part.find(({ id }) => id === focusRoot);
  if (focused !== undefined) return [focused];
  // A node without links refers to nothing, so it is not a root.
  if (part.length === 1) return [];
  const sources = part.filter(
    ({ neighbours, outgoing }) => neighbours.length === outgoing,
  );
  if (sources.length > 0) return sources;
  // Every node is pointed at, because of a cycle.
  return [part.reduce((best, node) => (goesBefore(node, best) ? node : best))];
}

function goesBefore(a: Linked, b: Linked): boolean {
  const order =
    b.outgoing - a.outgoing ||
    b.neighbours.length - a.neighbours.length ||
    a.index - b.index;
  return order < 0;
}

/**
 * The distance from each level to the next: the gap, or more where large nodes
 * would leave too little line between them.
 */
function levelSteps(
  nodes: readonly LayoutNode[],
  levels: ReadonlyMap<NodeId, number>,
  gap: number,
  line: number,
): readonly number[] {
  const widest: number[] = [];
  for (const { id, radius } of nodes) {
    const level = levels.get(id) ?? 0;
    widest[level] = Math.max(widest[level] ?? 0, radius);
  }
  return widest
    .slice(1)
    .map((next, level) => Math.max(gap, (widest[level] ?? 0) + next + line));
}

function rowTargets(
  nodes: readonly LayoutNode[],
  levels: ReadonlyMap<NodeId, number>,
  gap: number,
  line: number,
): ReadonlyMap<NodeId, LayoutTarget> {
  const rows = [0];
  for (const step of levelSteps(nodes, levels, gap, line)) {
    rows.push((rows.at(-1) ?? 0) + step);
  }
  const middle = (rows.at(-1) ?? 0) / 2;
  return new Map(
    [...levels].map(([id, level]) => [
      id,
      { kind: 'row', y: (rows[level] ?? 0) - middle },
    ]),
  );
}

function ringTargets(
  nodes: readonly LayoutNode[],
  levels: ReadonlyMap<NodeId, number>,
  gap: number,
  line: number,
): ReadonlyMap<NodeId, LayoutTarget> {
  // The room the nodes of each level need side by side.
  const rooms: number[] = [];
  for (const node of nodes) {
    const level = levels.get(node.id) ?? 0;
    rooms[level] = (rooms[level] ?? 0) + 2 * node.reach;
  }
  const steps = levelSteps(nodes, levels, gap, line);
  const radii: number[] = [];
  let r = 0;
  countLevels(levels).forEach((count, level) => {
    const crowded = (rooms[level] ?? 0) / (2 * Math.PI);
    if (level > 0) r = Math.max(r + (steps[level - 1] ?? gap), crowded);
    else if (count > 1) r = Math.max(gap / 2, crowded);
    radii.push(r);
  });
  return new Map(
    [...levels].map(([id, level]) => [
      id,
      { kind: 'ring', r: radii[level] ?? 0 },
    ]),
  );
}

/** How many nodes each level has. No level up to the deepest is empty. */
function countLevels(levels: ReadonlyMap<NodeId, number>): readonly number[] {
  const counts: number[] = [];
  for (const level of levels.values()) {
    while (counts.length <= level) counts.push(0);
    counts[level] = (counts[level] ?? 0) + 1;
  }
  return counts;
}

/** The middle of the cluster of each node. */
function clusterTargets(
  nodes: readonly LayoutNode[],
  gap: number,
): ReadonlyMap<NodeId, LayoutTarget> {
  // The squared reaches of each cluster, so that its area grows with theirs.
  const areas = new Map<string | null, number>();
  for (const { group, reach } of nodes) {
    areas.set(group, (areas.get(group) ?? 0) + reach ** 2);
  }
  // The nodes without a group come last.
  const groups = [...areas].sort(([a], [b]) => {
    if (a === null) return 1;
    return b === null ? -1 : compareCodePoints(a, b);
  });
  const centres = clusterCentres(
    groups.map(([, area]) => CLUSTER_SPREAD * Math.sqrt(area)),
    gap,
  );
  const places = new Map(groups.map(([key], index) => [key, centres[index]]));
  return new Map(
    nodes.map(({ id, group }) => [
      id,
      { kind: 'point', ...(places.get(group) ?? ORIGIN) },
    ]),
  );
}

/**
 * The clusters are discs on a circle, clockwise from the top. Each has a share
 * of the circle by its diameter and the gap, and the circle is the smallest on
 * which any two discs, not only neighbours, are the gap apart.
 */
function clusterCentres(
  radii: readonly number[],
  gap: number,
): readonly Point[] {
  if (radii.length < 2) return radii.map(() => ORIGIN);
  const whole = radii.reduce((sum, radius) => sum + 2 * radius + gap, 0);

  let angle = 0;
  const discs = radii.map((radius, index) => {
    // Half of both shares together: the angle between the two centres.
    if (index > 0) {
      const reach = (radii[index - 1] ?? 0) + radius + gap;
      angle += (2 * Math.PI * reach) / whole;
    }
    return { radius, angle };
  });
  let circle = 0;
  discs.forEach((first, index) => {
    for (const second of discs.slice(index + 1)) {
      const reach = first.radius + second.radius + gap;
      const between = second.angle - first.angle;
      circle = Math.max(circle, reach / (2 * Math.sin(between / 2)));
    }
  });
  return discs.map((disc) => ({
    x: circle * Math.sin(disc.angle),
    y: -circle * Math.cos(disc.angle),
  }));
}
