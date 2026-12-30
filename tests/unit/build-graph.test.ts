// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildGraph } from '../../src/core/data/build-graph.js';
import {
  compareGraphs,
  sameContent,
} from '../../src/core/data/compare-graphs.js';
import { showsColour } from '../../src/core/data/forms.js';
import type { Drawing } from '../../src/core/data/forms.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import type { SvgShape } from '../../src/core/types.js';
import { handMesh, handParts, handShape, linksOf } from '../helpers/graphs.js';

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
      border: null,
      level: null,
      image: null,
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

  it.each([
    [{}, {}],
    [{ color: 'teal', width: 2.5, line: 'dashed' }, null],
    [{ color: 'var(--x)', width: 3 }, { width: 3 }],
    [{ color: 7 }, {}],
    [{ width: -1, color: 'teal' }, { color: 'teal' }],
    [{ width: NaN }, {}],
    [{ width: '2' }, {}],
    [{ line: 'dotted', width: 2 }, { width: 2 }],
    // At most the size.
    [{ width: 99 }, { width: 8 }],
  ])('reads the border %o member by member', (border, expected) => {
    const plain = { color: null, width: 1, dashed: false };
    expect(node({ border }).border).toEqual(
      expected === null
        ? { color: 'teal', width: 2.5, dashed: true }
        : { ...plain, ...expected },
    );
  });

  it('has a level that is a whole number from 0, or none', () => {
    for (const level of [0, 3]) expect(node({ level }).level).toBe(level);
    for (const level of [-1, 1.5, NaN, Infinity, '2', null]) {
      expect(node({ level })).toEqual(node());
    }
  });

  it('has an image with an address and an opacity that can be used', () => {
    const src = 'data:image/gif;base64,R0lGODlh';
    expect(node({ image: { src } }).image).toEqual({ src, opacity: 1 });
    for (const opacity of [0, 0.4, 1]) {
      expect(node({ image: { src, opacity } }).image).toEqual({ src, opacity });
    }
    for (const opacity of [-0.1, 1.1, NaN, Infinity, '0.5', null]) {
      expect(node({ image: { src, opacity } }).image?.opacity).toBe(1);
    }
  });

  it('counts once among the unusable for an image without an address', () => {
    for (const image of [
      { src: 'javascript:alert(1)' },
      ...[{ src: ' blob:https://a.example/x' }, { src: 1 }, {}, null, 'x.png'],
    ]) {
      const both = { id: 'n', image, shape: 'star' } as unknown as GraphNode;
      const { graph, unusable } = buildGraph([both, { id: 'm' }], []);
      expect(graph.nodes.get('n')!.image).toBeNull();
      expect(unusable).toEqual(['n']);
      // Nor when it is given again.
      expect(buildGraph([both], [], graph).unusable).toEqual(['n']);
    }
  });

  it('has no border with width 0, on a picture and for what is none', () => {
    for (const border of [{ width: 0 }, null, 'solid', 7]) {
      expect(node({ border })).toEqual(node());
    }
    expect(node({ border: {}, shape: handShape() }).border).toBeNull();
    expect(node({ border: {}, shape: 'square' }).border).not.toBeNull();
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
              forms: [{ d: OUTER, evenOdd: false, fill: 'red', ...form }],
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
    const form = { d: OUTER, evenOdd: false, fill: 'red' };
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

describe('the forms of a node', () => {
  const read = (changes: object) => {
    const { graph, unusable } = buildGraph([{ id: 'n', ...changes }], []);
    const { square, picture, form3D, radius } = graph.nodes.get('n')!;
    return { square, picture, form3D, radius, unusable: unusable.length };
  };
  const shape = handShape('teal');
  const { drawing } = shape;
  const mesh = handMesh();
  const circle = {
    square: false,
    picture: null,
    form3D: 'sphere',
    radius: 8,
    unusable: 0,
  };
  const square = {
    ...circle,
    square: true,
    form3D: 'cube',
    radius: (8 * Math.sqrt(Math.PI)) / 2,
  };
  const picture = { ...circle, picture: drawing, form3D: drawing };

  it.each([
    ['neither', {}, circle],
    ['a circle', { shape: 'circle' }, circle],
    ['a square', { shape: 'square' }, square],
    ['an SVG shape', { shape }, picture],
    ['a cube alone', { shape3D: 'cube' }, { ...circle, form3D: 'cube' }],
    [
      'a sphere over a square',
      { shape: 'square', shape3D: 'sphere' },
      { ...square, form3D: 'sphere' },
    ],
    [
      'a cube over a picture',
      { shape, shape3D: 'cube' },
      { ...picture, form3D: 'cube' },
    ],
    [
      'a mesh over a picture',
      { shape, shape3D: mesh },
      { ...picture, form3D: mesh },
    ],
  ])('are those of the tables for %s', (_, changes, expected) => {
    expect(read(changes)).toEqual(expected);
  });

  it.each([
    ['null', null],
    ['an unknown word', 'star'],
    ['a shape without a drawing', { drawing: null }],
    ['an object that is no shape', {}],
  ])('count %s as omitted for shape, and as unusable', (_, given) => {
    expect(read({ shape: given })).toEqual({ ...circle, unusable: 1 });
  });

  it.each([
    ['null', null],
    ['an unknown word', 'cylinder'],
    ['an SVG shape', shape],
    ['half a mesh', { corners: [0, 0, 0] }],
  ])('count %s as omitted for shape3D, and as unusable', (_, shape3D) => {
    expect(read({ shape3D })).toEqual({ ...circle, unusable: 1 });
    expect(read({ shape: 'square', shape3D })).toEqual({
      ...square,
      unusable: 1,
    });
    expect(read({ shape, shape3D })).toEqual({ ...picture, unusable: 1 });
  });

  it('do not take an SVG shape as shape3D by their types', () => {
    const svg: SvgShape = shape;
    const taken: GraphNode = { id: 'n', shape: svg, shape3D: handMesh() };
    // @ts-expect-error An SVG shape is no form in 3D.
    const refused: GraphNode = { id: 'n', shape3D: svg };
    expect([taken.shape, refused.shape3D]).toEqual([svg, svg]);
  });

  it.each([
    'url(https://example.org/x.svg#a)',
    'URL("//example.org/x")',
    'var(--fill)',
    'u\\72l(https://example.org/x)',
    'no colour',
    null,
  ])('refuse a shape with the fill colour %s', (fill) => {
    expect(read({ shape: handShape(fill as string) })).toEqual({
      ...circle,
      unusable: 1,
    });
  });
});

describe('the colour of a node in its picture', () => {
  const asking = (current: unknown) => {
    const { drawing } = handShape() as { drawing: Drawing };
    const forms = drawing.forms.map((form) => ({ ...form, current }));
    return { drawing: { ...drawing, forms } };
  };

  it('is asked for by a form, and by nothing but true', () => {
    const read = (shape: SvgShape) =>
      buildGraph([{ id: 'n', shape }], []).unusable.length;
    expect(read(asking(true))).toBe(0);
    for (const wrong of [false, null, 1]) {
      expect(read(asking(wrong))).toBe(1);
      expect(showsColour(asking(wrong))).toBe(false);
    }
    expect(showsColour(asking(true))).toBe(true);
    expect(showsColour(handShape())).toBe(false);
  });

  it('is not seen in what is no shape', () => {
    for (const broken of [
      ...[undefined, null, 'circle', {}, { drawing: null }, { drawing: {} }],
      ...[{ drawing: { forms: 7 } }, { drawing: { forms: [null] } }],
      { drawing: { forms: new Array(2 ** 32 - 1) } },
    ]) {
      expect(showsColour(broken)).toBe(false);
    }
  });
});

describe('the line of a form', () => {
  const LINE = { color: 'red', width: 0.1, join: 'miter', cap: 'butt' };
  const usable = (line: unknown, form: object = {}) => {
    const { drawing } = handShape() as { drawing: Drawing };
    const forms = [{ ...drawing.forms[0]!, line, ...form }];
    const shape = { drawing: { ...drawing, forms } } as SvgShape;
    return buildGraph([{ id: 'n', shape }], []).unusable.length === 0;
  };
  const gap: number[] = [];
  gap.length = 2;

  it('can stand beside a fill or alone, on a subpath that is open', () => {
    const all = { current: true, fixed: true, dash: [0, 1.5] };
    expect(usable({ ...LINE, ...all })).toBe(true);
    const open = { d: 'M0 0L1 1M0 0L1 0Z', fill: undefined };
    expect(usable(LINE, open)).toBe(true);
    expect(usable(undefined, open)).toBe(false);
    expect(usable(undefined, { d: 'M0 0L1 1' })).toBe(false);
    expect(usable(LINE, { d: 'M0 0M0 0L1 1' })).toBe(false);
    expect(usable(LINE, { fill: undefined, current: true })).toBe(false);
  });

  it.each<readonly [string, unknown]>([
    ['nothing', null],
    ['an address', { ...LINE, color: 'url(https://example.org/x)' }],
    ['no colour', { ...LINE, color: undefined }],
    ['a false mark', { ...LINE, current: false }],
    ['a null for px', { ...LINE, fixed: null }],
    ...[0, -1, NaN, Infinity, 10_000_001, '1'].map(
      (width) => [`the width ${width}`, { ...LINE, width }] as const,
    ),
    ...[[], [0, 0], [1, -1], [NaN], [Infinity], ['1'], gap, 7, null].map(
      (dash) => [`the dashes ${String(dash)}`, { ...LINE, dash }] as const,
    ),
    ['too many dashes', { ...LINE, dash: Array(1_001).fill(1) }],
    ['another join', { ...LINE, join: 'arcs' }],
    ['another cap', { ...LINE, cap: undefined }],
  ])('makes a shape unusable with %s', (_, line) => {
    expect(usable(line)).toBe(false);
  });

  it('asks for the colour of the node too', () => {
    const asking = (line: unknown) =>
      showsColour({ drawing: { forms: [{ fill: 'red', line }] } });
    expect(asking({ ...LINE, current: true })).toBe(true);
    for (const line of [LINE, null, 7]) expect(asking(line)).toBe(false);
  });
});

describe('equal shapes and meshes', () => {
  const nodes = () => [
    { id: 'a', shape: handShape(), shape3D: handMesh() },
    { id: 'b', shape: handShape(), shape3D: handMesh() },
    // The same triangle with one corner elsewhere, and another colour.
    { id: 'c', shape: handShape('red'), shape3D: handMesh(2) },
    { id: 'd', shape3D: handParts() },
    { id: 'e', shape3D: handParts() },
    // Another colour of a part.
    { id: 'f', shape3D: handParts('teal') },
  ];
  const formsOf = ({ graph }: ReturnType<typeof buildGraph>) =>
    [...graph.nodes.values()].map(({ picture, form3D }) => ({
      picture,
      form3D,
    }));

  it('become one object in a delivery, and unequal ones stay apart', () => {
    const [a, b, c, d, e, f] = formsOf(buildGraph(nodes(), []));
    expect(b!.picture).toBe(a!.picture);
    expect(b!.form3D).toBe(a!.form3D);
    expect(c!.picture).not.toBe(a!.picture);
    expect(c!.form3D).not.toBe(a!.form3D);
    expect(d!.form3D).toEqual(handParts());
    expect(e!.form3D).toBe(d!.form3D);
    expect(f!.form3D).not.toBe(d!.form3D);
  });

  it('are told apart at once when a length is only claimed', () => {
    const claimed = () => {
      const corners: number[] = [];
      corners.length = 3 * 2 ** 30;
      return { corners, triangles: corners };
    };
    const nodes = ['a', 'b'].map((id) => ({ id, shape3D: claimed() }));
    expect(buildGraph(nodes, []).graph.nodes.size).toBe(2);
    const other = { ...handMesh(), triangles: claimed().triangles };
    expect(sameContent(other, { ...handMesh(), ...claimed() })).toBe(false);
  });

  it('are those of the delivery before, so that nothing differs', () => {
    const first = buildGraph(nodes(), []);
    const second = buildGraph(nodes(), [], first.graph);
    formsOf(second).forEach(({ picture, form3D }, index) => {
      expect(picture).toBe(formsOf(first)[index]!.picture);
      expect(form3D).toBe(formsOf(first)[index]!.form3D);
    });
    expect(compareGraphs(first.graph, second.graph)).toBeNull();
  });
});

describe('a difference in size or form', () => {
  const differ = (before: object, after: object) => {
    const first = buildGraph([{ id: 'n', ...before }], []).graph;
    const second = buildGraph([{ id: 'n', ...after }], [], first).graph;
    const diff = compareGraphs(first, second)!;
    expect([...diff.look.nodes]).toEqual(['n']);
    return { size: diff.size, size3D: diff.size3D };
  };
  const both = { size: true, size3D: true };
  const only2D = { size: true, size3D: false };
  const only3D = { size: false, size3D: true };

  it.each([
    ['another size', {}, { size: 9 }, both],
    ['circle to square', {}, { shape: 'square' }, both],
    ['square to circle', { shape: 'square' }, { shape: 'circle' }, both],
    ['only shape3D', {}, { shape3D: 'cube' }, only3D],
    ['another mesh', { shape3D: handMesh() }, { shape3D: handMesh(2) }, only3D],
    [
      'parts in another order',
      { shape3D: handParts() },
      { shape3D: { ...handParts(), parts: handParts().parts.toReversed() } },
      only3D,
    ],
    [
      'a shape under a shape3D',
      { shape3D: 'sphere' },
      { shape: handShape(), shape3D: 'sphere' },
      only2D,
    ],
    [
      'another picture',
      { shape: handShape() },
      { shape: handShape('red') },
      both,
    ],
  ])('is told apart for %s', (_, before, after, expected) => {
    expect(differ(before, after)).toEqual(expected);
  });

  it.each([
    [undefined, {}],
    [{ width: 2 }, {}],
    [{ color: 'red' }, {}],
    [{ line: 'dashed' }, {}],
  ])('has another look with the border %o in place of %o', (before, after) => {
    expect(differ({ border: before }, { border: after })).toEqual({
      ...{ size: false, size3D: false },
    });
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
      mark: null,
      bend: { index: 0, count: 1, flipped: false },
    });
  });

  it('has a mark with what can be used of its shape and text', () => {
    const shape = handShape();
    const { drawing } = shape;
    expect(link({ mark: { shape, text: 'x' } }).mark).toEqual({
      picture: drawing,
      text: 'x',
    });
    expect(link({ mark: { shape } }).mark).toEqual({
      picture: drawing,
      text: null,
    });
    const evil = handShape('url(https://a.example/x.svg#a)');
    for (const bad of [evil, 'square', null, {}, { drawing: 1 }]) {
      const mark = { shape: bad, text: 'x' };
      expect(link({ mark }).mark).toEqual({ picture: null, text: 'x' });
      expect(link({ mark: { shape: bad, text: '' } }).mark).toBeNull();
    }
    for (const mark of [null, 'x', 1, {}, { text: 1 }]) {
      expect(link({ mark }).mark).toBeNull();
    }
  });

  it('shares the drawing of a mark with equal ones, nodes and the graph before', () => {
    const nodes = [{ id: 'a', shape: handShape() }, { id: 'b' }];
    const links = (text?: string) =>
      ['x', 'y'].map((id) => ({
        ...{ id, source: 'a', target: 'b' },
        mark: { shape: handShape(), text },
      }));
    const { graph, unusable } = buildGraph(nodes, links());
    const { picture } = graph.nodes.get('a')!;
    for (const { mark } of graph.links) expect(mark!.picture).toBe(picture);
    expect(unusable).toEqual([]);
    const plain = [{ id: 'a' }, { id: 'b' }];
    const alone = buildGraph(plain, links()).graph;
    const again = buildGraph(plain, links(), alone).graph;
    expect(again.links[0]!.mark!.picture).toBe(alone.links[0]!.mark!.picture);
    expect(compareGraphs(alone, again)).toBeNull();
    const told = compareGraphs(
      alone,
      buildGraph(plain, links('new'), alone).graph,
    )!;
    expect(told).toMatchObject({ structure: false, groups: false });
    expect(told.look.links.size).toBe(2);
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
