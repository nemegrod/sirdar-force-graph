// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildGraph } from '../../src/core/data/build-graph.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import { linksOf } from '../helpers/graphs.js';

const node = (changes: object = {}) =>
  buildGraph([{ id: 'n', ...changes }], []).graph.nodes.get('n')!;
const link = (changes: object = {}) =>
  buildGraph(
    [{ id: 'a' }, { id: 'b' }],
    [{ source: 'a', target: 'b', ...changes }],
  ).graph.links[0]!;

describe('a node', () => {
  it('has the fixed look when none is given', () => {
    expect(node()).toEqual({
      id: 'n',
      label: 'n',
      spoken: null,
      caption: null,
      group: null,
      size: 8,
      square: false,
      picture: null,
      form3D: 'sphere',
      radius: 8,
      color: null,
      pattern: 'none',
      terms: ['n'],
      linkCount: 0,
    });
  });

  it('keeps every attribute that can be used', () => {
    const given = {
      label: 'Node',
      group: 'g',
      size: 12,
      color: 'rebeccapurple',
      pattern: 'dot',
      searchTerms: [' Other ', '', 'NAME'],
      caption: 'a caption',
      description: '',
    };
    expect(node(given)).toMatchObject({
      label: 'Node',
      group: 'g',
      radius: 12,
      color: 'rebeccapurple',
      pattern: 'dot',
      terms: ['node', 'other', 'name'],
      caption: 'a caption',
      // Given, and different from none.
      spoken: '',
    });
  });

  it('is as big as a square as it is as a circle', () => {
    const { square, radius } = node({ size: 10, shape: 'square' });
    expect(square).toBe(true);
    expect((2 * radius) ** 2).toBeCloseTo(Math.PI * 100);
  });

  it.each([
    [{ label: '' }],
    [{ label: 7 }],
    [{ size: 0 }],
    [{ size: -3 }],
    [{ size: NaN }],
    [{ size: Infinity }],
    [{ size: '12' }],
    [{ color: 'no colour' }],
    [{ color: 'url(https://example.org/x)' }],
    [{ shape: 'star' }],
    [{ pattern: 'stripes' }],
    [{ group: 4 }],
    [{ searchTerms: 'text' }],
  ])('counts %o as omitted', (changes) => {
    expect(node(changes)).toEqual(node());
  });

  it('takes no size or colour from its links or its group', () => {
    const { nodes } = buildGraph(
      [{ id: 'hub', group: 'g' }, { id: 'a' }, { id: 'b' }],
      linksOf('hub>a', 'hub>b', 'a>hub'),
    ).graph;
    expect(nodes.get('hub')).toMatchObject({ linkCount: 3 });
    for (const { radius, color } of nodes.values()) {
      expect([radius, color]).toEqual([8, null]);
    }
  });
});

describe('an SVG shape from outside', () => {
  const OUTER = 'M-0.8 -0.6L0.8,-0.6L0 0.6Z';
  const intake = (outer: string, form: object = {}) =>
    buildGraph(
      [
        {
          id: 'n',
          shape: {
            drawing: {
              forms: [{ d: OUTER, evenOdd: false, fill: null, ...form }],
              outer,
              bottom: 0.6,
              holes: false,
            },
          },
        },
      ],
      [],
    );
  const picture = ({ graph }: ReturnType<typeof intake>) =>
    graph.nodes.get('n')!.picture;

  it.each([
    OUTER,
    'M 0 0 L 30.5 0 C 1 2,3 4,5 -6.12345 Z M0 0L1 1Z',
    `M0 0${'L1 1'.repeat(200_000)}Z`,
  ])('is taken with path text in the form of the package', (d) => {
    const taken = intake(OUTER, { d });
    expect(taken.unusable).toEqual([]);
    expect(picture(taken)?.forms[0]?.d).toBe(d);
  });

  it.each([
    ['another command', 'M0 0Q1 1 2 2Z'],
    ['a relative command', 'M0 0l1 1Z'],
    ['an exponent', 'M0 0L1e3 1Z'],
    ['a missing number', 'M0 0L1Z'],
    ['a missing letter', 'M0 0L1 1 2 2Z'],
    ['foreign text', 'M0 0L1 1Z url(x)'],
    ['two spaces', 'M0 0L1  1Z'],
    ['too many digits', 'M0 0L12345678 1Z'],
    ['no end', 'M0 0L1 1'],
    ['nothing but a start', 'M0 0Z'],
    ['no start', 'L1 1Z'],
    ['nothing', ''],
  ])('counts as omitted with %s in a path text', (_, text) => {
    for (const broken of [intake(OUTER, { d: text }), intake(text)]) {
      expect(broken.unusable).toEqual(['n']);
      expect(picture(broken)).toBeNull();
    }
  });

  it('counts as omitted with gaps among its forms, however many', () => {
    const form = { d: OUTER, evenOdd: false, fill: null };
    for (const forms of [[], [form]]) {
      forms.length = 2 ** 32 - 1;
      const drawing = { forms, outer: OUTER, bottom: 0.6, holes: false };
      const { unusable } = buildGraph([{ id: 'n', shape: { drawing } }], []);
      expect(unusable).toEqual(['n']);
    }
  });

  it.each([
    ['a number above 1', 'M0 0L1.00001 1Z'],
    ['a curve', 'M0 0C0 0 0 0 1 1Z'],
  ])('counts as omitted with %s in the outer contour', (_, outer) => {
    expect(intake(OUTER, { d: outer }).unusable).toEqual([]);
    expect(intake(outer).unusable).toEqual(['n']);
  });
});

describe('a link', () => {
  it('has the fixed look when none is given', () => {
    expect(link()).toMatchObject({
      name: null,
      dashed: false,
      open: false,
      color: null,
      width: 1,
      weak: false,
      always: false,
      italic: false,
      bend: { index: 0, count: 1, flipped: false },
    });
  });

  it('keeps every attribute that can be used', () => {
    const given = {
      label: 'name',
      line: 'dashed',
      arrow: 'open',
      color: '#123456',
      width: 2.5,
      weak: true,
      labelAlways: true,
      labelItalic: true,
    };
    expect(link(given)).toMatchObject({
      name: 'name',
      dashed: true,
      open: true,
      color: '#123456',
      width: 2.5,
      weak: true,
      always: true,
      italic: true,
    });
  });

  it.each([
    [{ label: '' }],
    [{ line: 'dotted' }],
    [{ arrow: 'none' }],
    [{ color: 'var(--x)' }],
    [{ width: 0 }],
    [{ width: NaN }],
    [{ weak: 'yes' }],
  ])('counts %o as omitted', (changes) => {
    expect(link(changes)).toEqual(link());
  });

  it('knows its place among the links between the same two nodes', () => {
    const { links } = buildGraph(
      [{ id: 'b' }, { id: 'a' }, { id: 'c' }],
      linksOf('a>b', 'b>a', 'a>c', 'a>b', 'a>a', 'a>a'),
    ).graph;
    expect(links.map(({ bend }) => Object.values(bend))).toEqual([
      [0, 3, false],
      [1, 3, true],
      [0, 1, false],
      [2, 3, false],
      [0, 2, false],
      [1, 2, false],
    ]);
  });

  it('counts a loop once and is no neighbour of itself', () => {
    const { nodes, linksByNode, neighbours } = buildGraph(
      [{ id: 'a' }, { id: 'b' }],
      linksOf('a>a', 'a>b'),
    ).graph;
    expect(nodes.get('a')!.linkCount).toBe(2);
    expect(linksByNode.get('b')).toHaveLength(1);
    expect([...neighbours.get('a')!]).toEqual(['b']);
    expect([...neighbours.get('b')!]).toEqual(['a']);
  });
});

describe('faulty data', () => {
  const nodes: GraphNode[] = [
    { id: 'a', label: 'first' },
    { id: 'b' },
    { id: 'a', label: 'second' },
    { id: 5 } as unknown as GraphNode,
    null as unknown as GraphNode,
  ];
  const links: GraphLink[] = [
    { id: 'x', source: 'a', target: 'b' },
    { id: 'x', source: 'b', target: 'a' },
    { source: 'a', target: 'gone' },
    { source: 'gone', target: 'a' },
    ...linksOf('a>b', 'a>b'),
  ];

  it('is ignored: a taken id, and an end that is no node', () => {
    const { graph, given, ignored } = buildGraph(nodes, links);

    expect([...graph.nodes.values()].map(({ label }) => label)).toEqual([
      'first',
      'b',
    ]);
    expect(ignored.nodes).toEqual([nodes[2], nodes[3], nodes[4]]);
    expect(ignored.links).toEqual([links[1], links[2], links[3]]);
    // Links without an id are never taken for one another.
    expect(graph.links).toHaveLength(3);
    expect(graph.links.map(({ id }) => given.links.get(id))).toEqual([
      links[0],
      links[4],
      links[5],
    ]);
  });

  it('gives the graph of the same data without it, and alters nothing', () => {
    const before = JSON.stringify([nodes, links]);
    const clean = buildGraph(
      [nodes[0]!, nodes[1]!],
      [links[0]!, links[4]!, links[5]!],
    );
    expect(buildGraph(nodes, links).graph).toEqual(clean.graph);
    expect(JSON.stringify([nodes, links])).toBe(before);
  });

  it('never takes a given id for a made one', () => {
    const [made] = buildGraph([{ id: 'a' }], linksOf('a>a')).graph.links;
    const { ignored } = buildGraph(
      [{ id: 'a' }],
      [{ id: made!.id, source: 'a', target: 'a' }, ...linksOf('a>a')],
    );
    expect(ignored.links).toEqual([]);
  });
});
