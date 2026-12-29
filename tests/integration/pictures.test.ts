/** Nodes with an SVG as their shape in the 2D graph. */
import { afterEach, describe, expect, it } from 'vitest';
import type { Drawing } from '../../src/core/data/forms.js';
import { svgShape } from '../../src/core/index.js';
import type { GraphNode } from '../../src/core/index.js';
import {
  at,
  closeAll,
  drag,
  node,
  numbers,
  open,
  settled,
} from '../helpers/page.js';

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
/** Without the words that take the transparency from a colour. */
const fills = (id: string) =>
  forms(id).map(({ style }) =>
    style.fill.replace(/^rgb\(from (.*) r g b \/ 1\)$/, '$1'),
  );
const scale = (id: string) =>
  node(id).querySelector('.sfg-node-body')!.getAttribute('transform');

it('are drawn by their forms, each with its size', async () => {
  await open({ nodes: nodes(), links: [] });
  const expected = [
    ...['sfg-node-hit', 'sfg-node-body', 'sfg-node-hit', 'sfg-node-band'],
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
    ...['sfg-node-hit', 'sfg-node-body', 'sfg-node-hit', 'sfg-node-band'],
    ...['sfg-node-form', 'sfg-node-label'],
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

it('take the colour of each node where they ask for it', async () => {
  const flag = svgShape(
    '<svg color="navy"><path fill="red" d="M0 0H9V9Z"/><path fill="currentColor" d="M0 0V9H9Z"/></svg>',
  );
  const data = (color: string) => ({
    nodes: [
      { id: 'one', shape: flag, color },
      { id: 'two', shape: flag, color: '#00ff00' },
      { id: 'none', shape: flag },
    ],
    links: [],
  });
  const { graph } = await open(data('teal'));
  expect(fills('one')).toEqual(['red', 'teal']);
  expect(fills('two')).toEqual(['red', 'rgb(0, 255, 0)']);
  expect(fills('none')).toEqual(['red', 'navy']);
  graph.update(data('orange'));
  await settled();
  expect(fills('one')).toEqual(['red', 'orange']);
});

const part = (id: string, name: string) => node(id).querySelector(`.${name}`)!;

it('are opaque, whatever the transparency of a colour', async () => {
  const thin = svgShape('<svg><path fill="#f008" d="M0 0H9V9Z"/></svg>');
  await open({ nodes: [{ id: 'one', shape: thin }], links: [] });
  expect(forms('one')[0]!.style.fill).toMatch(/^rgb\(from .* r g b \/ 1\)$/);
});

it('are marked round their contour, and circles as ever', async () => {
  const { graph } = await open({
    nodes: nodes(),
    links: [{ source: 'one', target: 'round' }],
  });
  const { outer } = shared.drawing as Drawing;
  const band = part('one', 'sfg-node-band') as SVGElement;
  expect(band.getAttribute('d')).toBe(outer);
  expect(band.style.strokeWidth).toBe('0.1px');
  expect(node('one').querySelector('.sfg-node-pin')).toBeNull();
  // The pointer finds it near the middle, whatever its size, and in its holes.
  const [near, , within] = node('one').querySelectorAll('*');
  expect(near!.getAttribute('r')).toBe('10');
  expect(within!.getAttribute('d')).toBe(outer);

  graph.select('one');
  graph.highlight('one');
  await settled();
  for (const name of ['sfg-ring-selected', 'sfg-ring-highlighted']) {
    const ring = part('one', name);
    expect(ring.tagName).toBe('path');
    expect(ring.parentElement).toBe(node('one'));
  }
  // 20 by 10 at a size of 20: the half width, and the distance of the ring.
  const across = numbers(
    part('one', 'sfg-ring-selected').getAttribute('d')!,
  ).filter((_, i) => i % 2 === 0);
  expect(Math.max(...across)).toBeCloseTo(40 / Math.sqrt(5) + 4, 1);
  // Dimming acts on the children of a node, and all of a picture is in one.
  expect(
    [...node('two').children].map((each) => each.getAttribute('class')),
  ).toEqual(['sfg-node-hit', 'sfg-node-body', 'sfg-node-label']);

  await drag('one', 40, 0);
  await drag('round', 0, 40);
  const pin = part('one', 'sfg-node-pin') as SVGElement;
  expect(pin.nextElementSibling).toBe(part('one', 'sfg-node-band'));
  expect(pin.getAttribute('d')).toBe(outer);
  expect(pin.getAttribute('clip-path')).toBe(band.getAttribute('clip-path'));
  expect(pin.style.strokeWidth).toBe('0.2px');
  expect(node('round').querySelector('.sfg-node-pin')).toBeNull();
  // The line begins at the border and not in the middle.
  const [x, y] = numbers(
    document.querySelector('path.sfg-link')!.getAttribute('d')!,
  );
  const [middleX, middleY] = at('one');
  expect(Math.hypot(x! - middleX, y! - middleY)).toBeGreaterThan(8);

  // Dressed again, it keeps its marks, each once.
  const [one, ...others] = nodes();
  graph.update({ nodes: [{ ...one!, size: 30 }, ...others] });
  await settled();
  for (const name of ['sfg-node-pin', 'sfg-ring-selected']) {
    expect(node('one').querySelectorAll(`.${name}`)).toHaveLength(1);
  }
  graph.unpinAll();
  graph.select(null);
  await settled();
  expect(node('one').querySelector('.sfg-node-pin')).toBeNull();
  expect(node('one').querySelector('.sfg-ring-selected')).toBeNull();
});

it('with holes are cut off inside, by paths of their own graph', async () => {
  const solid = svgShape('<svg><path d="M0 0H9V9Z"/></svg>');
  const data = {
    nodes: [...nodes(), { id: 'solid', shape: solid }],
    links: [],
  };
  const first = await open(data);
  const second = await open(data);
  const paths = (element: Element) => [...element.querySelectorAll('clipPath')];
  const [one, two] = [first, second].map(({ element }) => paths(element));
  // Two nodes share the one drawing that has holes.
  expect(one).toHaveLength(1);
  expect(two).toHaveLength(1);
  expect(one![0]!.id).not.toBe(two![0]!.id);
  for (const { element } of [first, second]) {
    const used = [...element.querySelectorAll('.sfg-node-band')].map((band) =>
      band.getAttribute('clip-path'),
    );
    const own = `url(#${paths(element)[0]!.id})`;
    expect(used).toEqual([own, own, null]);
  }
  first.graph.update({ nodes: [{ id: 'solid', shape: solid }] });
  await settled();
  expect(paths(first.element)).toEqual([]);
  expect(paths(second.element)).toHaveLength(1);
});

describe('with lines', () => {
  /** An outline of 1.5 px and a dashed line in it, on 24 units. */
  const icon = svgShape(`<svg viewBox="0 0 24 24">
    <path fill="white" stroke="#112233" stroke-width="1.5" vector-effect="non-scaling-stroke"
      d="M2 2H22V22H2Z"/>
    <path fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2"
      stroke-linecap="round" d="M6 12H18"/></svg>`);
  const width = (each: Element) =>
    parseFloat((each as SVGElement).style.strokeWidth);
  const all = (id: string, name: string) => [
    ...node(id).querySelectorAll<SVGElement>(`.${name}`),
  ];

  it('are drawn over their fills, growing or in px', async () => {
    await open({
      nodes: [
        { id: 'small', shape: icon, size: 10, color: 'teal' },
        { id: 'large', shape: icon, size: 40 },
      ],
      links: [],
    });
    for (const [id, size] of [
      ['small', 10],
      ['large', 40],
    ] as const) {
      const [plate, dashes] = forms(id);
      expect(plate!.style.fill).toContain('white');
      expect(plate!.style.stroke).toBe('rgb(17, 34, 51)');
      expect(width(plate!) * size).toBeCloseTo(1.5);
      expect(plate!.style.strokeDasharray).toBe('');
      expect(dashes!.style.fill).toBe('none');
      expect(dashes!.getAttribute('d')).not.toContain('Z');
      // 24 units are 2.4 / sqrt(2) times the size.
      expect(width(dashes!)).toBeCloseTo(1.5 / (10 * Math.SQRT2), 3);
      expect(dashes!.style.strokeLinecap).toBe('round');
      expect(numbers(dashes!.style.strokeDasharray)).toEqual(
        [3, 2].map((v) => expect.closeTo(v / (10 * Math.SQRT2), 3)),
      );
      // Half the outline lies outside; the label is clear of it.
      const label = Number(part(id, 'sfg-node-label').getAttribute('y'));
      expect(label).toBeCloseTo(size / Math.SQRT2 + 0.75 + 3, 1);
      // The contour, the outline and the dashed line, each 1 px round it.
      expect(
        all(id, 'sfg-node-band').map((each) => width(each) * size),
      ).toEqual([
        2,
        3.5,
        expect.closeTo((1.5 * size) / (10 * Math.SQRT2) + 2, 1),
      ]);
    }
    expect(forms('small')[1]!.style.stroke).toContain('teal');
    expect(forms('large')[1]!.style.stroke).not.toContain('teal');
  });

  it('have marks and room that hold the lines', async () => {
    const wide = svgShape(
      '<svg><circle r="5" fill="none" stroke="red" stroke-width="10"/></svg>',
    );
    const { graph } = await open({
      nodes: [{ id: 'one', shape: wide, size: 20 }, { id: 'two' }],
      links: [{ source: 'one', target: 'two' }],
    });
    graph.select('one');
    await drag('one', 40, 0);
    expect(
      [...node('one').querySelector('.sfg-node-body')!.children].map((each) =>
        each.getAttribute('class'),
      ),
    ).toEqual([
      ...['sfg-node-hit', 'sfg-node-pin', 'sfg-node-pin'],
      ...['sfg-node-band', 'sfg-node-band', 'sfg-node-form'],
    ]);
    expect(all('one', 'sfg-node-pin').map((each) => width(each) * 20)).toEqual([
      ...[4, expect.closeTo(44, 1)],
    ]);
    expect(
      new Set(
        [...all('one', 'sfg-node-pin'), ...all('one', 'sfg-node-band')].map(
          (each) => each.getAttribute('clip-path'),
        ),
      ).size,
    ).toBe(1);
    // The line is 20 px to both sides of a circle of 20.
    const ring = numbers(part('one', 'sfg-ring-selected').getAttribute('d')!);
    expect(Math.max(...ring)).toBeCloseTo(44, 0);
    const [x, y] = numbers(
      document.querySelector('path.sfg-link')!.getAttribute('d')!,
    );
    const [middleX, middleY] = at('one');
    expect(Math.hypot(x! - middleX, y! - middleY)).toBeCloseTo(40, 0);
    // The least length of a link counts from the outer edge of the line.
    const [otherX, otherY] = at('two');
    expect(Math.hypot(otherX - middleX, otherY - middleY)).toBeGreaterThan(48);
    graph.unpinAll();
    await settled();
    expect(all('one', 'sfg-node-pin')).toEqual([]);
  });

  it('are closed when their dashes would be too many', async () => {
    const dashed = svgShape(`<svg stroke="red" fill="none" stroke-width="1">
      <circle r="5" stroke-dasharray="0.001"/>
      <circle r="5" stroke-dasharray="0.2" vector-effect="non-scaling-stroke"/></svg>`);
    await open({
      nodes: [
        { id: 'small', shape: dashed, size: 20 },
        { id: 'large', shape: dashed, size: 40 },
      ],
      links: [],
    });
    const dashes = (id: string) =>
      forms(id).map(({ style }) => style.strokeDasharray !== '');
    expect(dashes('small')).toEqual([false, true]);
    expect(dashes('large')).toEqual([false, false]);
  });
});
