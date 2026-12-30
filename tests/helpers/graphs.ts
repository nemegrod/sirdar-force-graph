/** Invented graphs without any meaning, and the graph that the core makes. */
import { buildGraph } from '../../src/core/data/build-graph.js';
import type { Graph } from '../../src/core/data/graph.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import type { MeshOfParts, SvgShape, WholeMesh } from '../../src/core/types.js';

export interface GraphData {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
}

/** `'a>b'` is a link from a to b, `'a>b:name'` one with a name. */
export const linksOf = (...specs: string[]): GraphLink[] =>
  specs.map((spec) => {
    const [ends = '', label] = spec.split(':');
    const [source = '', target = ''] = ends.split('>');
    return { source, target, label };
  });

/** The size that grows with the number of links, as an application may ask. */
export const sizeFor = (links: number) => Math.min(22, 5 + 0.6 * links);

/**
 * A hub with leaves, a chain, a circle, parallel links, loops, weak links to
 * squares, and a node without links; four groups and nodes without one.
 */
export function smallGraph(): GraphData {
  const nodes: GraphNode[] = [
    { id: 'kind', label: 'Kind', shape: 'square', group: 'k', size: 9 },
    { id: 'base', label: 'Base', shape: 'square', group: 'k', size: 9 },
    { id: 'hub', label: 'Hub', group: 'a', size: 14, color: '#3e6fa3' },
    { id: 'leaf1', label: 'Leaf one', group: 'b', size: 6 },
    { id: 'leaf2', label: 'Leaf two', group: 'b', size: 6, pattern: 'dot' },
    {
      id: 'leaf3',
      label: 'A leaf with a name that is far too long',
      group: 'b',
      size: 6,
    },
    { id: 'chain1', label: 'Chain one', group: 'c' },
    { id: 'chain2', label: 'Chain two', group: 'c' },
    { id: 'chain3', label: 'Chain three', pattern: 'hatch' },
    { id: 'ring1', label: 'Ring one', color: 'teal' },
    { id: 'ring2', label: 'Ring two' },
    { id: 'ring3', label: 'Ring three' },
    { id: 'spare', label: 'Spare', size: 5 },
  ];
  const weak = (source: string, target: string): GraphLink => ({
    source,
    target,
    label: 'is a',
    weak: true,
  });
  const links: GraphLink[] = [
    ...linksOf('hub>leaf1:has', 'hub>leaf2:has', 'hub>leaf3:has'),
    ...linksOf('hub>chain1:leads to', 'chain1>chain2', 'chain2>chain3'),
    ...linksOf('ring1>ring2', 'ring2>ring3', 'ring3>ring1'),
    // Parallel, in both directions, and two loops.
    ...linksOf('hub>chain1:is near', 'chain1>hub:is near'),
    ...linksOf('hub>hub:self', 'leaf1>leaf1:self'),
    {
      source: 'base',
      target: 'kind',
      label: 'a name that is much too long to be drawn whole',
      line: 'dashed',
      arrow: 'open',
      color: '#6b6a66',
      width: 1.5,
      labelAlways: true,
      labelItalic: true,
    },
    weak('hub', 'kind'),
    weak('leaf1', 'base'),
    weak('chain1', 'base'),
  ];
  return { nodes, links };
}

/** A hub with many leaves and a second, smaller star beside it. */
export function starGraph(): GraphData {
  const star = (hub: string, count: number) =>
    Array.from({ length: count }, (_, i) => `${hub}${i}>${hub}`);
  return sized(linksOf(...star('hub', 40), ...star('mid', 4), 'mid>hub'));
}

/** The nodes that the links name, each with the size for its links. */
export function sized(links: readonly GraphLink[]): GraphData {
  const counts = new Map<string, number>();
  for (const { source, target } of links) {
    for (const id of new Set([source, target])) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return {
    nodes: [...counts].map(([id, count]) => ({ id, size: sizeFor(count) })),
    links,
  };
}

/** A large graph, the same at every call. */
export function largeGraph(nodes: number, links: number): GraphData {
  // A linear congruential generator, so that no run differs.
  let seed = 1;
  const pick = () => {
    seed = (seed * 48271) % 2147483647;
    return `n${seed % nodes}`;
  };
  return {
    nodes: Array.from({ length: nodes }, (_, i) => ({
      id: `n${i}`,
      group: `g${i % 9}`,
    })),
    links: Array.from({ length: links }, () => ({
      source: pick(),
      target: pick(),
    })),
  };
}

/** The internal graph. With colours it needs a document. */
export const graphOf = ({ nodes, links }: GraphData): Graph =>
  buildGraph(nodes, links).graph;

/**
 * Machines and rooms of a bakery. The kinds are squares, joined by weak links.
 * The mixer, the oven and the cooler make a circle, the mixer has a loop, the
 * slicer and the packer a double link, and one node has no link.
 */
export function bakery(): GraphData {
  const node = (id: string, label: string, ...kinds: string[]): GraphNode => ({
    id,
    label,
    group: kinds[0],
    description: kinds.join(', '),
  });
  const kind = (id: string): GraphNode => ({ id, shape: 'square' });
  const is = (source: string, target: string): GraphLink => ({
    source,
    target,
    label: 'is a',
    weak: true,
  });
  return withSizes({
    nodes: [
      node('mixer', 'Mixer', 'Machine'),
      node('oven', 'Oven', 'Machine'),
      node('cooler', 'Cooler', 'Machine'),
      node('slicer', 'slicer', 'Machine'),
      node('packer', 'Packer', 'Machine', 'Thing'),
      node('scale', 'scale', 'Machine'),
      node('bakery', 'Bakery', 'Room'),
      node('trolley', 'trolley'),
      node('spare', 'Spare part'),
      kind('Machine'),
      kind('Room'),
      kind('Thing'),
    ],
    links: [
      ...linksOf('mixer>oven:feeds', 'mixer>mixer:feeds'),
      ...linksOf('oven>cooler:feeds', 'cooler>mixer:feeds'),
      ...linksOf('slicer>packer:feeds', 'slicer>packer:see also'),
      ...linksOf('mixer>bakery:stands in', 'trolley>bakery:stands in'),
      ...['mixer', 'oven', 'cooler', 'slicer', 'packer', 'scale'].map((id) =>
        is(id, 'Machine'),
      ),
      is('packer', 'Thing'),
      is('bakery', 'Room'),
    ],
  });
}

/** The same data with the size that each node gets from its links. */
export function withSizes({ nodes, links }: GraphData): GraphData {
  const count = (id: string) =>
    links.filter(({ source, target }) => source === id || target === id).length;
  return {
    nodes: nodes.map((node) => ({ ...node, size: sizeFor(count(node.id)) })),
    links,
  };
}

/**
 * A shape as `svgShape` would give it, made by hand: a triangle in canonical
 * path text. New objects at every call.
 */
export function handShape(fill = 'black'): SvgShape {
  const d = 'M-0.8 -0.6L0.8 -0.6L0 0.6Z';
  return {
    drawing: {
      forms: [{ d, evenOdd: false, fill }],
      outer: d,
      bottom: 0.6,
      holes: false,
    },
  };
}

/** A mesh of one triangle, the last corner as high as said. New at every call. */
export const handMesh = (height = 1): WholeMesh => ({
  corners: [0, 0, 0, 1, 0, 0, 0, height, 0],
  triangles: [0, 1, 2],
});

/**
 * Fifty nodes `n0` to `n49`. `n0` is linked to `n1` to `n13`, and `n13` to `n40`
 * to `n49`; the first twelve have no other link, and the rest none at all.
 */
export function fifty(): GraphData {
  const linked = (from: string, first: number, last: number) =>
    Array.from({ length: last - first + 1 }, (_, i) => `${from}>n${first + i}`);
  return {
    nodes: Array.from({ length: 50 }, (_, i) => ({ id: `n${i}` })),
    links: linksOf(...linked('n0', 1, 13), ...linked('n13', 40, 49)),
  };
}

/** The same triangle seen from both sides, each in a colour. New at every call. */
export const handParts = (front = 'red', back = 'blue'): MeshOfParts => ({
  corners: handMesh().corners,
  parts: [
    { triangles: [0, 1, 2], color: front },
    { triangles: [0, 2, 1], color: back },
  ],
});
