/*
 * The simulation of the 3D graph: the forces of the 2D force layout and a third
 * axis. It is made anew at each switch and reads no layout and no pin of 2D. A
 * node is fixed, in all three directions, while it is pinned in 3D or dragged.
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d';
import type { ForceSimulation } from 'd3-force-3d';
import { followingForm, halfWidth } from '../core/data/forms.js';
import type {
  Graph,
  ModelLink,
  ModelNode,
  NodeId,
} from '../core/data/graph.js';
import { nodeReach } from '../core/stage/geometry.js';
import {
  ALPHA_DECAY,
  ALPHA_MIN,
  DRAG_ALPHA,
  LAYOUT_FORCES,
} from '../core/stage/layout-engine.js';
import type { ResolvedSettings } from '../core/types.js';
import type { Point, Point3D } from '../core/view/types.js';
import { solidOf } from './solids.js';
import type { Solid } from './solids.js';

/** How far from the plane of the 2D graph a node starts, at most. */
const START_DEPTH = 20;
/** What the forces leave of an overlap when they have settled, in px. */
const TOLERANCE = 1;
/** Its multiples are spread evenly between 0 and 1. */
const GOLDEN = 0.618034;
/** The turn between two points of a Fibonacci lattice on a sphere. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export interface Node3D {
  readonly id: NodeId;
  /** Half the side of a cube, else the size of the node. */
  radius: number;
  /** A cube. */
  square: boolean;
  /** The plate that is drawn in place of a sphere or cube. */
  solid: Solid | null;
  /** The radius of the sphere that holds the node. */
  body: number;
  /** The sphere it takes against collision. */
  reach: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Set while the node is fixed: the library holds it there. */
  fx?: number | null;
  fy?: number | null;
  fz?: number | null;
}

export interface Arrangement3D {
  readonly nodes: ReadonlySet<NodeId>;
  readonly links: readonly ModelLink[];
  readonly linkDistance: number;
  readonly repulsion: number;
  readonly settings: Pick<ResolvedSettings, 'layout' | 'spacing'>;
  /**
   * What places a newcomer beside another node. Without it, a node starts where
   * its object is, as after a focus has ended.
   */
  readonly anchoring?: Anchoring | null;
}

export interface Anchoring {
  /** In a focus: the members whose entry is new, each to what brought it in. */
  readonly broughtInBy: ReadonlyMap<NodeId, NodeId> | null;
  readonly selection: NodeId | null;
}

interface EngineEvents {
  /** After each step of an animated run. */
  tick(): void;
  /** An animated run has ended. */
  settled(): void;
}

export class Engine3D {
  private nodes = new Map<NodeId, Node3D>();
  private readonly simulation: ForceSimulation<Node3D>;
  private animating = false;
  /** The nodes of the arrangement before; null before the first. */
  private shown: ReadonlySet<NodeId> | null = null;
  private pins: ReadonlyMap<NodeId, Point3D> = new Map();
  /** The least length of line between two linked nodes. */
  private minLinkLength = 0;
  /**
   * The nodes being dragged, each with where it was before; the first is the one
   * that is held. None: no drag.
   */
  private drag: readonly { readonly node: Node3D; readonly from: Point3D }[] =
    [];

  constructor(
    graph: Graph,
    places: ReadonlyMap<NodeId, Point>,
    on: EngineEvents,
  ) {
    [...graph.nodes.values()].forEach((node, index) => {
      const place = places.get(node.id);
      // All finite: the library replaces every coordinate of a node that
      // lacks one.
      const finite = (value: number | undefined) =>
        value !== undefined && Number.isFinite(value) ? value : 0;
      this.nodes.set(node.id, {
        id: node.id,
        ...formOf(node),
        reach: 0,
        x: finite(place?.x),
        y: -finite(place?.y),
        z: START_DEPTH * (2 * ((index * GOLDEN) % 1) - 1),
        vx: 0,
        vy: 0,
        vz: 0,
      });
    });
    // It starts by itself.
    this.simulation = forceSimulation<Node3D>([], 3)
      .stop()
      .alphaDecay(ALPHA_DECAY)
      .alphaMin(ALPHA_MIN)
      .on('tick', () => on.tick())
      .on('end', () => {
        this.animating = false;
        on.settled();
      });
  }

  /**
   * Takes over new data. What stays keeps its place, speed and pin. What is new
   * has no place yet: the library gives it one when it is first shown, unless
   * the arrangement that must follow puts it beside another node.
   */
  setGraph(graph: Graph): void {
    const before = this.nodes;
    this.nodes = new Map();
    for (const node of graph.nodes.values()) {
      const { id } = node;
      const nowhere = { x: NaN, y: NaN, z: NaN, vx: 0, vy: 0, vz: 0 };
      const kept = before.get(id) ?? { id, reach: 0, ...nowhere };
      this.nodes.set(id, Object.assign(kept, formOf(node)));
    }
    // A drag that loses a node is let go whole.
    if (this.dragged.some((id) => !this.nodes.has(id))) this.cancelDrag();
    this.pins = new Map([...this.pins].filter(([id]) => this.nodes.has(id)));
  }

  /**
   * True when one of the nodes given has less room than the spacing demands:
   * another shown node reaches into its own, or a link of it is too short. To be
   * asked after an arrangement.
   */
  isTight(changed: ReadonlySet<NodeId>, links: readonly ModelLink[]): boolean {
    const near = (a: Node3D, b: Node3D, least: number) =>
      a !== b &&
      Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < least - TOLERANCE;
    const shown = this.simulation.nodes();
    return (
      shown.some(
        (a) =>
          changed.has(a.id) && shown.some((b) => near(a, b, a.reach + b.reach)),
      ) ||
      links.some(({ source, target }) => {
        if (!changed.has(source) && !changed.has(target)) return false;
        const [a, b] = [this.node(source), this.node(target)];
        return near(a, b, a.radius + b.radius + this.minLinkLength);
      })
    );
  }

  node(id: NodeId): Node3D {
    const node = this.nodes.get(id);
    if (node === undefined) throw new Error('unknown node');
    return node;
  }

  /** True while an animated run is under way. */
  get running(): boolean {
    return this.animating;
  }

  /** Sets the nodes and forces; starts nothing. A running run goes on. */
  arrange({
    nodes,
    links: shown,
    linkDistance,
    repulsion,
    settings,
    anchoring = null,
  }: Arrangement3D): void {
    const { layout, spacing } = settings;
    this.minLinkLength = spacing.minLinkLength;
    for (const node of this.nodes.values()) {
      node.reach = nodeReach(node.body, false, spacing.aroundNode);
    }
    const before = this.shown;
    this.shown = new Set(nodes);
    if (before !== null && anchoring !== null) {
      this.placeNewcomers(before, shown, linkDistance, anchoring);
    }
    const links = shown
      .filter(({ source, target }) => source !== target)
      .map(({ source, target }) => ({ source, target }));
    const distances = links.map(({ source, target }) =>
      Math.max(
        linkDistance,
        this.node(source).radius +
          this.node(target).radius +
          this.minLinkLength,
      ),
    );
    const { centrePull, repulsionReach } = layout;
    // Before the nodes: the old links may name nodes that have left.
    this.simulation.force('link', null);
    this.simulation.nodes([...nodes].map((id) => this.node(id)));
    const link = forceLink<Node3D, (typeof links)[number]>(links)
      .id(({ id }) => id)
      .distance((_, index) => distances[index] ?? linkDistance);
    this.simulation
      .force('link', link)
      .force(
        'charge',
        forceManyBody<Node3D>()
          .strength(-repulsion * LAYOUT_FORCES.force.charge)
          .distanceMax(repulsionReach),
      )
      .force(
        'collide',
        forceCollide<Node3D>(({ reach }) => reach).iterations(2),
      )
      .force('x', forceX<Node3D>(0).strength(centrePull))
      .force('y', forceY<Node3D>(0).strength(centrePull))
      .force('z', forceZ<Node3D>(0).strength(centrePull));
  }

  /**
   * Puts each node that is new beside its anchor: in a focus the node that
   * brought it in, else the neighbour shown before that has the most newcomers,
   * of equals the selected one, else the first of the model.
   */
  private placeNewcomers(
    before: ReadonlySet<NodeId>,
    links: readonly ModelLink[],
    linkDistance: number,
    { broughtInBy, selection }: Anchoring,
  ): void {
    const order = [...this.nodes.keys()];
    const newcomers = order.filter(
      (id) => this.shown?.has(id) === true && !before.has(id),
    );
    if (newcomers.length === 0) return;

    // The neighbours of each newcomer that were shown before.
    const neighbours = new Map<NodeId, Set<NodeId>>(
      newcomers.map((id) => [id, new Set()]),
    );
    for (const { source, target } of links) {
      if (before.has(target)) neighbours.get(source)?.add(target);
      if (before.has(source)) neighbours.get(target)?.add(source);
    }
    const count = new Map<NodeId, number>();
    for (const near of neighbours.values()) {
      for (const id of near) count.set(id, (count.get(id) ?? 0) + 1);
    }
    const rank = new Map(order.map((id, index) => [id, index]));
    const better = (a: NodeId, b: NodeId) =>
      (count.get(b) ?? 0) - (count.get(a) ?? 0) ||
      Number(b === selection) - Number(a === selection) ||
      (rank.get(a) ?? 0) - (rank.get(b) ?? 0);

    const groups = new Map<NodeId, NodeId[]>();
    for (const id of newcomers) {
      const anchor =
        broughtInBy?.get(id) ?? [...(neighbours.get(id) ?? [])].sort(better)[0];
      if (anchor === undefined) continue;
      groups.set(anchor, [...(groups.get(anchor) ?? []), id]);
    }

    // An anchor that is new itself gets its place before those around it.
    const waiting = new Set([...groups.values()].flat());
    while (groups.size > 0) {
      const [anchor, group] =
        [...groups].find(([id]) => !waiting.has(id)) ?? [...groups][0]!;
      this.placeAround(anchor, group, linkDistance);
      groups.delete(anchor);
      for (const id of group) waiting.delete(id);
    }
  }

  /** Spreads nodes evenly on a sphere round another (a Fibonacci lattice). */
  private placeAround(
    anchor: NodeId,
    group: readonly NodeId[],
    linkDistance: number,
  ): void {
    const centre = this.node(anchor);
    group.forEach((id, index) => {
      // In its pinned place already; the others keep the places they would have
      // with it.
      if (this.pins.has(id)) return;
      const node = this.node(id);
      const distance = Math.max(
        linkDistance,
        centre.radius + node.radius + this.minLinkLength,
      );
      const up = 1 - (2 * index + 1) / group.length;
      const across = Math.sqrt(1 - up * up);
      const angle = GOLDEN_ANGLE * index;
      node.x = centre.x + distance * across * Math.cos(angle);
      node.y = centre.y + distance * up;
      node.z = centre.z + distance * across * Math.sin(angle);
      node.vx = 0;
      node.vy = 0;
      node.vz = 0;
    });
  }

  /** The nodes being dragged, the one that is held first. */
  get dragged(): readonly NodeId[] {
    return this.drag.map(({ node }) => node.id);
  }

  /**
   * Puts each node with a new pin or a new place there and fixes it, shown or
   * not, and frees where it is each that has lost its pin. Starts nothing. A
   * dragged node is left alone: the drag goes before a pin.
   */
  setPins(pins: ReadonlyMap<NodeId, Point3D>): void {
    const dragged = new Set(this.dragged);
    for (const id of this.pins.keys()) {
      if (!pins.has(id) && !dragged.has(id)) free(this.node(id));
    }
    for (const [id, at] of pins) {
      const before = this.pins.get(id);
      const same =
        before !== undefined &&
        before.x === at.x &&
        before.y === at.y &&
        before.z === at.z;
      if (!same && !dragged.has(id)) fix(this.node(id), at);
    }
    this.pins = pins;
  }

  /**
   * Takes hold of nodes, by the first of them. With `animate` the other nodes
   * adjust around them while they move, warming up gradually; without, no run is
   * started.
   */
  beginDrag(ids: readonly NodeId[], animate: boolean): void {
    this.drag = ids.map((id) => {
      const node = this.node(id);
      return { node, from: placeOf(node) };
    });
    for (const { node, from } of this.drag) fix(node, from);
    if (!animate) return;
    this.animating = true;
    this.simulation
      .alpha(Math.max(this.simulation.alpha(), ALPHA_MIN))
      .alphaTarget(DRAG_ALPHA)
      .restart();
  }

  /** Puts the first node there, and the others as far from where they were. */
  dragTo(at: Point3D): void {
    const [held, ...others] = this.drag;
    if (held === undefined) return;
    fix(held.node, at);
    const { x, y, z } = held.from;
    for (const { node, from } of others) {
      fix(node, {
        x: from.x + (at.x - x),
        y: from.y + (at.y - y),
        z: from.z + (at.z - z),
      });
    }
  }

  /**
   * Leaves the nodes fixed where they are and answers those places, null without
   * a drag; the pins follow from the view state.
   */
  endDrag(): ReadonlyMap<NodeId, Point3D> | null {
    if (this.drag.length === 0) return null;
    const places = new Map(
      this.drag.map(({ node }) => [node.id, placeOf(node)]),
    );
    this.drag = [];
    this.simulation.alphaTarget(0);
    return places;
  }

  /** Puts each node back to its place, fixed only if it is pinned. */
  cancelDrag(): void {
    if (this.drag.length === 0) return;
    for (const { node, from } of this.drag) {
      fix(node, from);
      if (!this.pins.has(node.id)) free(node);
    }
    this.drag = [];
    this.simulation.alphaTarget(0);
  }

  /**
   * Raises the run to at least `alpha`. With `animate` it takes one step a
   * frame; without, it is computed to its end within the call.
   */
  heat(alpha: number, animate: boolean): void {
    this.stop();
    this.simulation.alpha(Math.max(this.simulation.alpha(), alpha));
    if (animate) {
      this.animating = true;
      this.simulation.restart();
      return;
    }
    // Asked for reduced motion in the middle of a drag: the count must end.
    this.simulation.alphaTarget(0);
    while (this.simulation.alpha() >= ALPHA_MIN) this.simulation.tick();
  }

  stop(): void {
    this.simulation.stop();
    this.animating = false;
  }
}

/** The size and form of a node in space, whatever it is in 2D. */
function formOf(node: ModelNode) {
  const { form3D, size } = node;
  const own = typeof form3D === 'string' ? null : solidOf(form3D, size);
  // A mesh that cannot be used counts as none.
  const form = typeof form3D === 'string' ? form3D : followingForm(node);
  const solid = own ?? (typeof form === 'string' ? null : solidOf(form, size));
  const square = solid === null && form === 'cube';
  const radius = halfWidth(size, square);
  return {
    radius,
    square,
    body: square ? radius * Math.sqrt(3) : radius,
    solid,
  };
}

const placeOf = ({ x, y, z }: Node3D): Point3D => ({ x, y, z });

/** Puts the node at a place, without velocity, and holds it there. */
function fix(node: Node3D, { x, y, z }: Point3D): void {
  Object.assign(node, { x, y, z, fx: x, fy: y, fz: z, vx: 0, vy: 0, vz: 0 });
}

function free(node: Node3D): void {
  node.fx = null;
  node.fy = null;
  node.fz = null;
}
