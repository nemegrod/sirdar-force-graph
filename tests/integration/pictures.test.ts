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

it('are drawn by their forms, each with its size and colour', async () => {
  await open({ nodes: nodes(), links: [] });
  const expected = [
    ...['sfg-node-hit', 'sfg-node-body'],
    ...['sfg-node-form', 'sfg-node-form', 'sfg-node-label'],
  ];
  // No pattern.
  expect(elements('one')).toEqual(expected);
  expect(elements('two')).toEqual(expected);
  expect([scale('one'), scale('two')]).toEqual(['scale(20)', 'scale(6)']);
  expect(fills('one')).toEqual(['teal', 'red']);
  expect(fills('two')).toEqual(['', 'red']);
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
  graph.update({ nodes: [{ ...one!, size: 30, color: 'navy' }, ...others] });
  await settled();
  expect(fills('one')).toEqual(['navy', 'blue']);
  expect(scale('one')).toBe('scale(30)');
});
