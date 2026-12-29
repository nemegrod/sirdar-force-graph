// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nodeReach } from '../../src/core/stage/geometry.js';
import {
  layoutLevels,
  layoutTargets,
  type LayoutLink,
  type LayoutNode,
  type LayoutTarget,
} from '../../src/core/stage/layout-targets.js';
import type { LayoutKind } from '../../src/core/index.js';
import {
  graphOf,
  largeGraph,
  smallGraph,
  type GraphData,
} from '../helpers/graphs.js';

const GAP = 80;
const LAYOUTS = ['layered', 'radial', 'grouped'] as const;

/** A radius of 8 gives the node a disc of 14 px: 8 and the clearance of 6. */
const node = (
  id: string,
  group: string | null = null,
  radius = 8,
): LayoutNode => ({ id, group, level: null, radius, reach: radius + 6 });
const nodesOf = (...ids: string[]) => ids.map((id) => node(id));
/** `'a>b'` is a link from a to b. */
const linksOf = (...specs: string[]): LayoutLink[] =>
  specs.map((spec) => {
    const [source = '', target = ''] = spec.split('>');
    return { source, target };
  });

const levels = (
  ids: string,
  links: LayoutLink[],
  focusRoot: string | null = null,
) =>
  Object.fromEntries(
    layoutLevels(nodesOf(...ids.split(' ')), links, focusRoot),
  );

const targets = (
  layout: LayoutKind,
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[] = [],
  focusRoot: string | null = null,
) =>
  layoutTargets(layout, nodes, links, {
    focusRoot,
    linkDistance: GAP,
    minLinkLength: 40,
  });

type Targets = ReadonlyMap<string, LayoutTarget>;

function row(map: Targets, id: string): number {
  const target = map.get(id);
  if (target?.kind !== 'row') throw new Error(`${id} has no row`);
  return target.y;
}

function ring(map: Targets, id: string): number {
  const target = map.get(id);
  if (target?.kind !== 'ring') throw new Error(`${id} has no ring`);
  return target.r;
}

function point(map: Targets, id: string): { x: number; y: number } {
  const target = map.get(id);
  if (target?.kind !== 'point') throw new Error(`${id} has no point`);
  return { x: target.x, y: target.y };
}

function numbers(map: Targets): number[] {
  return [...map.values()].flatMap((target) =>
    Object.values(target).filter((value) => typeof value === 'number'),
  );
}

/** Every one of the nodes, and nothing else, has a finite target. */
function expectTargetPerNode(map: Targets, nodes: readonly LayoutNode[]) {
  expect([...map.keys()].sort()).toEqual(nodes.map(({ id }) => id).sort());
  expect(numbers(map).filter((value) => !Number.isFinite(value))).toEqual([]);
}

// r has two links down to a and b; a has one to c.
const tree = nodesOf('c', 'a', 'r', 'b');
const treeLinks = linksOf('r>a', 'r>b', 'a>c');

describe('given levels', () => {
  /** `'a:3'` is a node with the level 3, `'a'` one without. */
  const given = (...specs: string[]) =>
    specs.map((spec) => {
      const [id = '', level] = spec.split(':');
      return { ...node(id), level: level === undefined ? null : Number(level) };
    });
  const levelsOf = (nodes: LayoutNode[], links: LayoutLink[], focus?: string) =>
    Object.fromEntries(layoutLevels(nodes, links, focus ?? null));

  it('put the few above the many that point at them', () => {
    const nodes = given('a:1', 'b:1', 'c:1', 'few:0');
    const links = linksOf('a>few', 'b>few', 'c>few');
    const rows = targets('layered', nodes, links);
    const rings = targets('radial', nodes, links);
    expect(ring(rings, 'few')).toBe(0);
    for (const id of ['a', 'b', 'c']) {
      expect(row(rows, id)).toBeGreaterThan(row(rows, 'few'));
      expect(ring(rings, id)).toBeGreaterThan(0);
    }
  });

  it('are the only rule, close gaps, and leave the others for the last', () => {
    const nodes = given('x', 'b:7', 'a:2', 'c:900000000', 'y', 'd:7');
    const expected = { a: 0, b: 1, d: 1, c: 2, x: 3, y: 3 };
    expect(levelsOf(nodes, [])).toEqual(expected);
    expect(levelsOf(nodes, linksOf('x>a', 'x>y', 'c>b'), 'y')).toEqual(
      expected,
    );
    expectTargetPerNode(targets('layered', nodes), nodes);
    expectTargetPerNode(targets('radial', nodes), nodes);
  });

  it('count for nothing in clusters', () => {
    const plain = nodesOf('a', 'b');
    expect(targets('grouped', given('a:3', 'b'))).toEqual(
      targets('grouped', plain),
    );
  });
});

describe('roots and levels', () => {
  it('counts links from the nodes nothing points at, in either direction', () => {
    expect(levels('c a r b', treeLinks)).toEqual({ r: 0, a: 1, b: 1, c: 2 });
    // q is a second source of the same part; x is one link from a root.
    expect(levels('p x q', linksOf('p>x', 'q>x'))).toEqual({
      p: 0,
      q: 0,
      x: 1,
    });
    expect(levels('p x y q', linksOf('p>x', 'x>y', 'q>y'))).toEqual({
      p: 0,
      x: 1,
      y: 1,
      q: 0,
    });
  });

  it('takes a shown focused node as the only root of its part', () => {
    expect(
      levels('r a b c s t', [...treeLinks, ...linksOf('s>t')], 'c'),
    ).toEqual({ c: 0, a: 1, r: 2, b: 3, s: 0, t: 1 });
  });

  it('roots each separate part on its own', () => {
    expect(levels('a b c d e', linksOf('a>b', 'c>d', 'd>e'))).toEqual({
      a: 0,
      b: 1,
      c: 0,
      d: 1,
      e: 2,
    });
  });

  it('breaks a pure cycle by outgoing links, then all links, then order', () => {
    // b has two links out, counting the double link.
    expect(levels('a b c', linksOf('a>b', 'b>c', 'b>c', 'c>a'))).toEqual({
      a: 1,
      b: 0,
      c: 1,
    });
    // One link out each; c has most links in all.
    expect(
      levels('a b c d', linksOf('a>c', 'b>c', 'c>d', 'd>a', 'd>b')),
    ).toMatchObject({ d: 0 });
    expect(
      levels('a b c d', linksOf('a>b', 'b>c', 'c>a', 'c>d', 'd>c', 'a>c')),
    ).toMatchObject({ c: 0 });
    // All equal: the first in model order.
    expect(levels('b c a', linksOf('a>b', 'b>c', 'c>a'))).toEqual({
      b: 0,
      c: 1,
      a: 1,
    });
  });

  it('ignores self links', () => {
    // The self link neither points at a, nor makes s a linked node.
    expect(levels('a b s', linksOf('a>a', 'a>b', 's>s'))).toEqual({
      a: 0,
      b: 1,
      s: 2,
    });
  });

  it('puts nodes without links one level below the rest', () => {
    expect(levels('lone a b c', linksOf('a>b', 'b>c'))).toEqual({
      a: 0,
      b: 1,
      c: 2,
      lone: 3,
    });
    expect(levels('a b', [])).toEqual({ a: 0, b: 0 });
    expect(levels('a b lone', linksOf('a>b'), 'lone')).toEqual({
      a: 0,
      b: 1,
      lone: 0,
    });
  });

  it('ignores a focused node that is not shown', () => {
    // As does a link with an end that is not shown.
    const links = [...treeLinks, ...linksOf('hidden>r', 'c>hidden')];
    expect(levels('r a b c', links, 'hidden')).toEqual({
      r: 0,
      a: 1,
      b: 1,
      c: 2,
    });
  });
});

describe('layered', () => {
  it('stands the levels in rows from the top, roots uppermost', () => {
    const map = targets('layered', tree, treeLinks);
    expect(row(map, 'r')).toBe(-GAP);
    expect(row(map, 'a')).toBe(0);
    expect(row(map, 'b')).toBe(0);
    expect(row(map, 'c')).toBe(GAP);
  });

  it('counts the row of the nodes without links when centring', () => {
    const map = targets('layered', nodesOf('a', 'b', 'lone'), linksOf('a>b'));
    expect(['a', 'b', 'lone'].map((id) => row(map, id))).toEqual([
      -GAP,
      0,
      GAP,
    ]);
  });
});

describe('rows and rings of large nodes', () => {
  it('stand far enough apart for 40 px of line', () => {
    const large = [node('a', null, 22), node('b', null, 22)];
    const link = linksOf('a>b');
    const layered = targets('layered', large, link);
    expect(row(layered, 'b') - row(layered, 'a')).toBe(22 + 22 + 40);
    const radial = targets('radial', large, link);
    expect(ring(radial, 'b') - ring(radial, 'a')).toBe(22 + 22 + 40);
  });
});

describe('radial', () => {
  it('stands the levels on rings, farther out the farther from the centre', () => {
    const map = targets('radial', tree, treeLinks);
    expect(ring(map, 'r')).toBe(0);
    expect(ring(map, 'a')).toBe(GAP);
    expect(ring(map, 'b')).toBe(GAP);
    expect(ring(map, 'c')).toBe(2 * GAP);
  });

  it('centres a shown focused node', () => {
    const map = targets('radial', tree, treeLinks, 'c');
    expect(ring(map, 'c')).toBe(0);
    expect(ring(map, 'a')).toBeLessThan(ring(map, 'r'));
    expect(ring(map, 'r')).toBeLessThan(ring(map, 'b'));
  });

  it('gives several roots a ring of half the link distance', () => {
    const map = targets('radial', nodesOf('a', 'b'));
    expect([ring(map, 'a'), ring(map, 'b')]).toEqual([GAP / 2, GAP / 2]);
  });

  it('gives bigger nodes more room on a crowded ring', () => {
    const leaves = Array.from({ length: 100 }, (_, i) => `n${i}`);
    const radiusAt = (size: number) =>
      ring(
        targets(
          'radial',
          [node('hub'), ...leaves.map((id) => node(id, null, size))],
          linksOf(...leaves.map((leaf) => `hub>${leaf}`)),
        ),
        'n0',
      );
    expect(radiusAt(12)).toBeCloseTo((100 * 2 * (12 + 6)) / (2 * Math.PI));
    expect(radiusAt(12)).toBeGreaterThan(radiusAt(6));
  });

  it('enlarges a crowded ring to 28 px per node of radius 8', () => {
    const leaves = Array.from({ length: 100 }, (_, i) => `n${i}`);
    const map = targets(
      'radial',
      nodesOf('hub', ...leaves),
      linksOf(...leaves.map((leaf) => `hub>${leaf}`)),
    );
    expect(ring(map, 'n0')).toBeCloseTo((100 * 28) / (2 * Math.PI));
    expect(ring(map, 'n0')).toBeGreaterThan(GAP);
  });
});

describe('grouped', () => {
  // Three groups and two nodes without one, given out of order.
  const nodes = [
    node('none1'),
    node('c1', 'c'),
    node('a1', 'a'),
    node('b1', 'b'),
    node('a2', 'a'),
    node('b2', 'b'),
    node('c2', 'c'),
    node('none2'),
  ];
  const map = targets('grouped', nodes);
  const ids = ['a1', 'b1', 'c1', 'none1'];

  it('puts the members of a group, and those of none, together', () => {
    for (const name of ['a', 'b', 'c', 'none']) {
      expect(point(map, `${name}2`)).toEqual(point(map, `${name}1`));
    }
    expect(new Set(ids.map((id) => JSON.stringify(point(map, id)))).size).toBe(
      4,
    );
  });

  it('sets the clusters clockwise from the top, those without a group last', () => {
    const angles = ids.map((id) => {
      const { x, y } = point(map, id);
      return (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
    });
    expect(angles[0]).toBeCloseTo(0);
    expect(angles).toEqual([...angles].sort((a, b) => a - b));
    const radii = ids.map((id) =>
      Math.hypot(point(map, id).x, point(map, id).y),
    );
    for (const radius of radii) expect(radius).toBeCloseTo(radii[0] ?? 0);
  });

  it('orders the groups by the characters of their texts', () => {
    // By code point: not by number, by language or by UTF-16 unit.
    const names = ['\u{1F600}', '\uFF5E', 'b', 'a10', 'a2', 'B'];
    const map = targets(
      'grouped',
      names.map((name) => node(name, name)),
    );
    const angle = (id: string) => {
      const { x, y } = point(map, id);
      return (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
    };
    expect(names.toSorted((a, b) => angle(a) - angle(b))).toEqual([
      'B',
      'a10',
      'a2',
      'b',
      '\uFF5E',
      '\u{1F600}',
    ]);
  });

  it.each([
    ['of equal size', [2, 2, 2, 2]],
    ['uneven, small ones between large ones', [300, 1, 300, 1]],
  ])(
    'keeps every pair of discs at least the link distance apart: %s',
    (_, sizes) => {
      const members = sizes.flatMap((size, group) =>
        Array.from({ length: size }, (_, i) =>
          node(`${group}-${i}`, `${group}`),
        ),
      );
      const places = targets('grouped', members);
      const discs = sizes.map((size, group) => ({
        ...point(places, `${group}-0`),
        // 1.5 * sqrt(sum of (radius + 6) squared).
        radius: 1.5 * Math.sqrt(size * 14 ** 2),
      }));
      discs.forEach((a, i) => {
        for (const b of discs.slice(i + 1)) {
          const between =
            Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
          expect(between).toBeGreaterThanOrEqual(GAP - 1e-6);
        }
      });
    },
  );

  it('puts a single group at the origin', () => {
    for (const group of ['3', null]) {
      const one = targets('grouped', [node('a', group), node('b', group)]);
      expect([point(one, 'a'), point(one, 'b')]).toEqual([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
    }
  });
});

describe('any graph', () => {
  const graphs: [string, LayoutNode[], LayoutLink[]][] = [
    ['empty', [], []],
    ['one node', [node('a', '1')], []],
    ['no links', nodesOf('a', 'b', 'c'), []],
    ['separate parts', nodesOf('a', 'b', 'c', 'd'), linksOf('a>b', 'c>d')],
    ['a cycle', nodesOf('a', 'b', 'c'), linksOf('a>b', 'b>c', 'c>a')],
    ['a self link only', [node('a')], linksOf('a>a')],
    ['hidden link ends', nodesOf('a'), linksOf('a>gone', 'gone>a')],
  ];

  it.each(graphs)(
    'gives each shown node one finite target: %s',
    (_, nodes, links) => {
      for (const layout of LAYOUTS) {
        for (const focusRoot of [null, 'a', 'gone']) {
          expectTargetPerNode(targets(layout, nodes, links, focusRoot), nodes);
        }
      }
    },
  );

  it('gives no target in the force layout', () => {
    expect(targets('force', tree, treeLinks).size).toBe(0);
  });

  it('gives the same result for the same input and leaves it unchanged', () => {
    const nodes = Object.freeze(
      tree.map((entry, i) => Object.freeze({ ...entry, group: `${i % 2}` })),
    );
    const links = Object.freeze(treeLinks.map((link) => Object.freeze(link)));
    const before = JSON.stringify([nodes, links]);
    for (const layout of LAYOUTS) {
      expect(targets(layout, nodes, links, 'a')).toEqual(
        targets(layout, nodes, links, 'a'),
      );
    }
    expect(JSON.stringify([nodes, links])).toBe(before);
  });

  it('does not overflow the stack on a long chain', () => {
    const ids = Array.from({ length: 5000 }, (_, i) => `n${i}`);
    const nodes = nodesOf(...ids);
    const links = ids.slice(1).map((target, i) => ({
      source: `n${i}`,
      target,
    }));
    expect(layoutLevels(nodes, links, null).get('n4999')).toBe(4999);
    for (const layout of LAYOUTS) {
      expectTargetPerNode(targets(layout, nodes, links), nodes);
    }
  });

  it('needs no D3 and no browser: it imports pure modules only', () => {
    const valueImports = (path: string) =>
      (
        readFileSync(join(process.cwd(), `src/core/${path}.ts`), 'utf8').match(
          /^import\b[^;]*;/gm,
        ) ?? []
      )
        .filter((statement) => !statement.startsWith('import type '))
        .map((statement) => statement.split("'")[1]);

    expect(valueImports('stage/layout-targets')).toEqual([
      '../data/compare-code-points.js',
    ]);
    expect(valueImports('data/compare-code-points')).toEqual([]);
    expect(valueImports('stage/geometry')).toEqual([
      '../cut-label.js',
      './contour.js',
    ]);
    expect(valueImports('stage/contour')).toEqual(['../data/plane.js']);
    expect(valueImports('data/plane')).toEqual([]);
    expect(valueImports('cut-label')).toEqual([]);
  });
});

/** A full graph, as the engine will hand it over. */
function load(data: GraphData) {
  const graph = graphOf(data);
  const nodes = [...graph.nodes.values()].map(
    ({ id, group, level, radius, square }): LayoutNode => ({
      id,
      group,
      level,
      radius,
      reach: nodeReach(radius, square, 6),
    }),
  );
  return { nodes, links: graph.links };
}

describe.each([
  ['the small graph', load(smallGraph())],
  ['a large graph', load(largeGraph(300, 900))],
])('%s', (_, { nodes, links }) => {
  it('gets a finite target for every node in each layout', () => {
    expect(nodes.length).toBeGreaterThan(0);
    for (const layout of LAYOUTS) {
      expectTargetPerNode(targets(layout, nodes, links), nodes);
    }
  });

  it('clusters a node with its group, apart from the others', () => {
    const map = targets('grouped', nodes, links);
    const groupAt = new Map<string, string | null>();
    for (const { id, group } of nodes) {
      const at = JSON.stringify(point(map, id));
      expect(groupAt.get(at) ?? group).toBe(group);
      groupAt.set(at, group);
    }
    expect(groupAt.size).toBe(new Set(nodes.map((n) => n.group)).size);
  });
});
