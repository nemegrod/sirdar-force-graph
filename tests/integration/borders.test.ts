/** Circles and squares with a border in the 2D graph. */
import { afterEach, expect, it } from 'vitest';
import type { GraphNode } from '../../src/core/index.js';
import { handShape } from '../helpers/graphs.js';
import {
  closeAll,
  drag,
  node,
  numbers,
  open,
  settled,
} from '../helpers/page.js';

afterEach(closeAll);

const part = (id: string, name: string) =>
  node(id).querySelector<SVGElement>(`.${name}`)!;
const sizes = (id: string, name: string, ...keys: string[]) =>
  keys.map((key) => Number(part(id, name).getAttribute(key)));
const childrenOf = (element: Element) =>
  [...element.children].map((each) => each.getAttribute('class'));
const show = (nodes: GraphNode[]) => open({ nodes, links: [] });

it('lie inside the edge, over the fill and its pattern', async () => {
  await show([
    { id: 'thin', size: 20, border: {} },
    {
      ...{ id: 'box', shape: 'square', size: 20, pattern: 'hatch' },
      border: { color: 'teal', width: 3 },
    },
    { id: 'dot', pattern: 'dot', size: 20, border: { width: 99 } },
  ]);
  expect(childrenOf(node('thin'))).toEqual(['sfg-node-body', 'sfg-node-label']);
  expect(sizes('thin', 'sfg-node-shape', 'r')).toEqual([20]);
  expect(sizes('thin', 'sfg-node-border', 'r')).toEqual([19.5]);
  const { style } = part('thin', 'sfg-node-border');
  expect(style.strokeWidth).toBe('1px');
  // From the style sheet.
  expect(style.stroke).toBe('');
  expect(style.strokeDasharray).toBe('');

  expect(childrenOf(part('box', 'sfg-node-body'))).toEqual([
    ...['sfg-node-shape', 'sfg-node-hatch', 'sfg-node-border'],
  ]);
  const half = 10 * Math.sqrt(Math.PI) - 1.5;
  expect(sizes('box', 'sfg-node-border', 'x', 'width', 'rx')).toEqual([
    ...[expect.closeTo(-half), expect.closeTo(2 * half), 0.5],
  ]);
  expect(part('box', 'sfg-node-border').style.stroke).toBe('teal');
  // As wide as the size: from the edge to the middle.
  expect(childrenOf(part('dot', 'sfg-node-body')).at(-1)).toBe(
    'sfg-node-border',
  );
  expect(sizes('dot', 'sfg-node-border', 'r')).toEqual([10]);
  expect(part('dot', 'sfg-node-border').style.strokeWidth).toBe('20px');
});

it('keep the corners of a square when they are wide', async () => {
  const box = { shape: 'square', size: 20 } as const;
  await show([
    { id: 'narrow', ...box, border: { width: 3.9 } },
    { id: 'wide', ...box, border: { width: 4 } },
    { id: 'wider', ...box, border: { width: 9, line: 'dashed' } },
    { id: 'round', size: 20, border: { width: 9 } },
  ]);
  const cuts = [...document.querySelectorAll('.sfg-node clipPath')];
  expect(cuts).toHaveLength(2);
  expect(cuts[0]!.id).not.toBe(cuts[1]!.id);
  ['wide', 'wider'].forEach((id, i) => {
    const border = part(id, 'sfg-node-border');
    expect(border.previousElementSibling).toBe(cuts[i]);
    expect(border.getAttribute('clip-path')).toBe(`url(#${cuts[i]!.id})`);
    // The edge of the node, as its shape has it.
    const [edge, shape] = [
      cuts[i]!.firstElementChild!,
      part(id, 'sfg-node-shape'),
    ];
    for (const key of ['x', 'y', 'width', 'height', 'rx']) {
      expect(edge.getAttribute(key)).toBe(shape.getAttribute(key));
    }
  });
  for (const id of ['narrow', 'round']) {
    expect(part(id, 'sfg-node-border').hasAttribute('clip-path')).toBe(false);
  }
});

it('have a whole number of dashes, at least four', async () => {
  await show([
    { id: 'one', size: 20, border: { width: 1.5, line: 'dashed' } },
    { id: 'small', size: 2, border: { line: 'dashed' } },
    { id: 'box', shape: 'square', border: { width: 2, line: 'dashed' } },
  ]);
  const half = 4 * Math.sqrt(Math.PI) - 1;
  for (const [id, length, count] of [
    ['one', 2 * Math.PI * 19.25, 16],
    ['small', 2 * Math.PI * 1.5, 4],
    ['box', 8 * (half - 1) + 2 * Math.PI, 5],
  ] as const) {
    const { style } = part(id, 'sfg-node-border');
    const [dash, gap] = numbers(style.strokeDasharray) as [number, number];
    expect(length / (dash + gap)).toBeCloseTo(count, 3);
    expect(dash).toBeGreaterThan(gap);
  }
});

it('stay when a node is pinned, whose mark is outside', async () => {
  const nodes: GraphNode[] = [
    { id: 'one', size: 20, border: {} },
    { id: 'box', shape: 'square', border: {} },
    { id: 'plain' },
  ];
  const { graph } = await show(nodes);
  for (const id of ['one', 'box', 'plain']) await drag(id, 30, 0);
  expect(childrenOf(part('one', 'sfg-node-body'))).toEqual([
    ...['sfg-node-pin', 'sfg-node-shape', 'sfg-node-border'],
  ]);
  // Its inner side is the edge, so that a transparent fill shows none of it.
  expect(sizes('one', 'sfg-node-pin', 'r')).toEqual([21]);
  expect(part('one', 'sfg-node-pin').style.strokeWidth).toBe('2px');
  const half = 4 * Math.sqrt(Math.PI) + 1;
  expect(sizes('box', 'sfg-node-pin', 'x', 'width', 'rx')).toEqual([
    ...[expect.closeTo(-half), expect.closeTo(2 * half), 3],
  ]);
  expect(part('box', 'sfg-node-pin').tagName).toBe('rect');
  expect(node('one').classList.contains('is-framed')).toBe(true);
  expect(part('plain', 'sfg-node-pin')).toBeNull();
  expect(node('plain').classList.contains('is-framed')).toBe(false);

  // Dressed again, it keeps its mark, once, and then loses the border.
  graph.update({ nodes: [{ ...nodes[0]!, border: { width: 2 } }, nodes[1]!] });
  await settled();
  expect(node('one').querySelectorAll('.sfg-node-pin')).toHaveLength(1);
  graph.update({ nodes: [{ id: 'one', size: 20 }, nodes[1]!] });
  await settled();
  expect(childrenOf(node('one'))).toEqual(['sfg-node-shape', 'sfg-node-label']);
  expect(node('one').classList.contains('is-framed')).toBe(false);

  graph.unpinAll();
  await settled();
  expect(part('box', 'sfg-node-pin')).toBeNull();
});

it('are not drawn where there is none', async () => {
  await show([
    { id: 'zero', border: { width: 0 } },
    { id: 'picture', shape: handShape(), border: { width: 2 } },
    { id: 'plain' },
  ]);
  expect(document.querySelector('.sfg-node-border, .is-framed')).toBeNull();
  // Exactly the elements of a node that gives none.
  const written = (id: string) => node(id).innerHTML.replace(`>${id}<`, '><');
  expect(written('zero')).toBe(written('plain'));
  expect(childrenOf(node('plain'))).toEqual([
    ...['sfg-node-hit', 'sfg-node-shape', 'sfg-node-label'],
  ]);
});
