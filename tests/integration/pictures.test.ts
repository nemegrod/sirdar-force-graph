/** Nodes with an SVG as their shape in the 2D graph. */
import { afterEach, expect, it } from 'vitest';
import type { Drawing } from '../../src/core/data/forms.js';
import { svgShape } from '../../src/core/index.js';
import type { GraphNode } from '../../src/core/index.js';
import { closeAll, node, open, settled } from '../helpers/page.js';

afterEach(closeAll);

/** 20 by 10, so that its lowest point is above that of the circle round it. */
const shape = (colour = 'red') =>
  svgShape(
    `<svg><path d="M0 0H20V10H0ZM2 2V8H8V2Z"/><path fill="${colour}" d="M12 2H18V8H12Z"/></svg>`,
  );
const shared = shape();
const nodes = (colour?: string): GraphNode[] => {
  const given = colour === undefined ? shared : shape(colour);
  return [
    { id: 'one', shape: given, size: 20, color: 'teal', pattern: 'hatch' },
    { id: 'two', shape: given, size: 6, pattern: 'dot' },
    { id: 'round', color: 'teal', pattern: 'dot' },
    { id: 'box', shape: 'square', shape3D: 'sphere' },
  ];
};

/** Of the form without a fill, as the browser writes it. */
const BLACK = 'rgb(0, 0, 0)';

const elements = (id: string) =>
  [...node(id).querySelectorAll('*')].map(
    (each) => each.getAttribute('class') ?? each.tagName,
  );
const forms = (id: string) => [
  ...node(id).querySelectorAll<SVGPathElement>('path.sfg-node-form'),
];
const fills = (id: string) => forms(id).map(({ style }) => style.fill);
const scale = (id: string) =>
  node(id).querySelector('.sfg-node-body')!.getAttribute('transform');

it('are drawn by their forms, each with its size', async () => {
  await open({ nodes: nodes(), links: [] });
  const expected = [
    ...['sfg-node-hit', 'sfg-node-body'],
    ...['sfg-node-form', 'sfg-node-form', 'sfg-node-label'],
  ];
  // No pattern.
  expect(elements('one')).toEqual(expected);
  expect(elements('two')).toEqual(expected);
  expect([scale('one'), scale('two')]).toEqual(['scale(20)', 'scale(6)']);
  // Not the colour of the node.
  expect(fills('one')).toEqual([BLACK, 'red']);
  expect(fills('two')).toEqual([BLACK, 'red']);
  expect(forms('one').map((form) => form.getAttribute('d'))).toEqual(
    (shared.drawing as Drawing).forms.map(({ d }) => d),
  );
  // Half as high as wide: the lowest point is at 1 / sqrt(5) of the size.
  const label = node('one').querySelector('.sfg-node-label')!;
  expect(Number(label.getAttribute('y'))).toBeCloseTo(20 / Math.sqrt(5) + 3, 2);

  // As without pictures.
  expect(elements('round')).toEqual([
    ...['sfg-node-hit', 'sfg-node-shape', 'sfg-node-dot', 'sfg-node-label'],
  ]);
  expect(node('box').querySelector('rect.sfg-node-shape')).not.toBeNull();
  expect(elements('box')).toHaveLength(3);
});

it('stay for equal data and follow other data', async () => {
  const { graph } = await open({ nodes: nodes(), links: [] });
  const before = forms('one');
  graph.update({ nodes: nodes('red') });
  await settled();
  expect(forms('one')).toEqual(before);
  expect(forms('one')[0]).toBe(before[0]);

  const [one, ...others] = nodes('blue');
  graph.update({ nodes: [{ ...one!, size: 30 }, ...others] });
  await settled();
  expect(fills('one')).toEqual([BLACK, 'blue']);
  expect(scale('one')).toBe('scale(30)');
});

it('cut holes by the rule of each form, and ignore a form of 3D', async () => {
  const pierced = svgShape(
    `<svg><path fill-rule="evenodd" d="M0 0H20V20H0ZM5 5H15V15H5Z"/></svg>`,
  );
  await open({
    nodes: [
      { id: 'one', shape: pierced, shape3D: 'cube' },
      { id: 'two', shape: shared },
    ],
    links: [],
  });
  expect(forms('one').map((form) => form.getAttribute('fill-rule'))).toEqual([
    'evenodd',
  ]);
  expect(forms('two')[0]!.getAttribute('fill-rule')).toBe('nonzero');
  expect(elements('one')).toEqual([
    ...['sfg-node-hit', 'sfg-node-body', 'sfg-node-form', 'sfg-node-label'],
  ]);
});

it('follow another shape or size, each by itself', async () => {
  const data = (one: Partial<GraphNode>) => ({
    nodes: [{ id: 'one', shape: shared, size: 20, color: 'teal', ...one }],
    links: [],
  });
  const { graph } = await open(data({}));
  const given = async (one: Partial<GraphNode>) => {
    graph.update(data(one));
    await settled();
  };

  await given({ shape: shape('blue') });
  expect(fills('one')).toEqual([BLACK, 'blue']);
  await given({ size: 30 });
  expect(scale('one')).toBe('scale(30)');
  await given({ shape: shape('blue'), size: 30, color: 'navy' });
  expect(fills('one')).toEqual([BLACK, 'blue']);
  await given({ shape: 'circle' });
  expect(forms('one')).toEqual([]);
  expect(node('one').querySelector('circle.sfg-node-shape')).not.toBeNull();
  await given({});
  expect(fills('one')).toEqual([BLACK, 'red']);
  expect(node('one').querySelector('.sfg-node-shape')).toBeNull();
});
