/** Nodes with an image in the 2D graph. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { svgShape } from '../../src/core/index.js';
import type { GraphNode } from '../../src/core/index.js';
import { fakeImages } from '../helpers/fake-image.js';
import {
  closeAll,
  marked,
  node,
  open,
  pause,
  places,
  settle,
  settled,
} from '../helpers/page.js';

let images: ReturnType<typeof fakeImages>;
beforeEach(() => {
  images = fakeImages();
});
afterEach(() => {
  closeAll();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const A = 'https://a.example/a.png';
const B = 'data:image/svg+xml,%3Csvg/%3E';
const part = (id: string, name = 'sfg-node-image') =>
  node(id).querySelector<SVGElement>(`.${name}`)!;
const childrenOf = (element: Element) =>
  [...element.children].map((each) => each.getAttribute('class'));
const show = (nodes: GraphNode[]) => open({ nodes, links: [] });
/** Waits for the frame in which what has come is drawn. */
const drawn = async () => {
  await pause(50);
  await settle();
};
const shown = () => [...document.querySelectorAll('image')];

/** A box with a hole, filled and with a line, before a filled bar. */
const picture = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20">
    <path fill="#fff" fill-rule="evenodd" stroke="#222" stroke-width="2"
      d="M0 0H40V20H0Z M10 5H30V15H10Z"/>
    <path fill="#c33" d="M2 2H8V18H2Z"/>
  </svg>`);

it('lie over the fill and its pattern and under the border', async () => {
  const image = { src: A };
  const plain: GraphNode[] = [
    { id: 'round', size: 20, pattern: 'dot' },
    { id: 'box', size: 20, shape: 'square', border: { width: 6 } },
  ];
  await show(plain);
  const before = node('box').outerHTML.replace(/edge-\d+/g, '');
  const round = node('round').outerHTML;
  closeAll();

  await show([
    { ...plain[0]!, image: { ...image, opacity: 0.4 } },
    { ...plain[1]!, image },
  ]);
  const at = places();
  // As without it until it has come, but for the ids of clip paths.
  expect(node('round').outerHTML).toBe(round);
  const same = (text: string) => text.replace(/sfg-\d+-[\w-]+-hatch/g, '');
  expect(same(node('box').outerHTML.replace(/edge-\d+/g, ''))).toBe(
    same(before),
  );
  images.load(A);
  await drawn();
  expect(places()).toEqual(at);

  expect(childrenOf(node('round'))).toEqual([
    ...['sfg-node-body', 'sfg-node-label'],
  ]);
  expect(childrenOf(part('round', 'sfg-node-body'))).toEqual([
    ...['sfg-node-shape', 'sfg-node-dot', null, 'sfg-node-image'],
  ]);
  const drawnImage = part('round');
  const read = (...keys: string[]) =>
    keys.map((key) => drawnImage.getAttribute(key));
  expect(read('href', 'opacity', 'x', 'y', 'width', 'height')).toEqual([
    ...[A, '0.4', '-20', '-20', '40', '40'],
  ]);
  expect(read('preserveAspectRatio', 'aria-hidden')).toEqual([
    ...['xMidYMid slice', 'true'],
  ]);
  const clip = drawnImage.previousElementSibling!;
  expect(read('clip-path')).toEqual([`url(#${clip.id})`]);
  expect(clip.querySelector('circle')!.getAttribute('r')).toBe('20');

  expect(childrenOf(part('box', 'sfg-node-body'))).toEqual([
    ...['sfg-node-shape', null, 'sfg-node-image', null, 'sfg-node-border'],
  ]);
  expect(
    part('box').previousElementSibling!.querySelector('rect')!.outerHTML,
  ).toContain('rx="2"');
  const ids = [...document.querySelectorAll('clipPath')].map(({ id }) => id);
  expect(new Set(ids).size).toBe(3);
});

it('lie in a picture between its fills and its lines', async () => {
  await show([{ id: 'n', size: 20, shape: picture, image: { src: A } }]);
  const before = childrenOf(part('n', 'sfg-node-body'));
  images.load(A);
  await drawn();
  const body = part('n', 'sfg-node-body');
  expect(childrenOf(body)).toEqual([
    ...before,
    ...[null, 'sfg-node-image', 'sfg-node-form'],
  ]);
  const [first, second, line] = [
    ...body.querySelectorAll<SVGElement>('.sfg-node-form'),
  ].map(({ style }) => style);
  expect([first!.stroke, second!.stroke]).toEqual(['', '']);
  expect([line!.fill, line!.stroke]).toEqual(['none', 'rgb(34, 34, 34)']);
  // The box round the contour, and the contour without its hole.
  const [x, y] = ['x', 'y'].map((key) => Number(part('n').getAttribute(key)));
  expect(x! / y!).toBeCloseTo(2);
  const cut = part('n').previousElementSibling!.querySelector('path')!;
  expect(cut.getAttribute('d')!.match(/Z/g)).toHaveLength(1);
});

it('are loaded once for each address, and only for shown nodes', async () => {
  const { graph } = await open({
    nodes: [
      { id: 'a', image: { src: A } },
      { id: 'b', image: { src: A } },
      { id: 'c', image: { src: B } },
      { id: 'plain' },
    ],
    links: [],
    isVisible: ({ id }) => id !== 'c',
  });
  expect(images.asked()).toEqual([A]);
  images.load(A);
  await drawn();
  expect(shown()).toHaveLength(2);

  graph.update({ isVisible: undefined });
  await settled();
  expect(images.asked()).toEqual([A, B]);
  expect(shown()).toHaveLength(2);
  images.load(B);
  await drawn();
  expect(part('c').getAttribute('href')).toBe(B);
  expect(images.asked()).toEqual([A, B]);
});

it('are tried once when they fail, for any node, without a word', async () => {
  const said = ['warn', 'error'] as const;
  const spies = said.map((name) => vi.spyOn(console, name));
  const { graph } = await show([{ id: 'a', image: { src: A } }]);
  const before = node('a').outerHTML;
  images.fail(A);
  await drawn();
  expect(node('a').outerHTML).toBe(before);

  graph.update({ nodes: [{ id: 'b' }] });
  await settled();
  graph.update({ nodes: [{ id: 'b', image: { src: A } }] });
  await settled();
  expect(images.asked()).toEqual([A]);
  expect(shown()).toEqual([]);
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

it('are tried again as data only when no node had them any more', async () => {
  const nodes = (...ids: string[]) =>
    ids.map((id) => ({ id, image: { src: B } }));
  const { graph } = await show(nodes('a'));
  images.fail(B);
  graph.update({ nodes: nodes('a', 'b') });
  await settled();
  expect(images.asked()).toEqual([B]);
  graph.update({ nodes: [{ id: 'a' }] });
  graph.update({ nodes: [{ id: 'a' }] });
  await settled();
  graph.update({ nodes: nodes('a') });
  await settled();
  expect(images.asked()).toEqual([B, B]);
});

it('follow new data, and keep focus, marks and the place of a pin', async () => {
  const nodes = (image?: GraphNode['image']) => [{ id: 'a', size: 20, image }];
  const { graph } = await show(nodes());
  const plain = node('a').outerHTML;
  graph.update({ nodes: nodes({ src: A }) });
  await settled();
  expect(node('a').outerHTML).toBe(plain);
  graph.pin('a');
  graph.select('a');
  await settled();
  const element = node('a');
  element.focus();
  images.load(A);
  await drawn();
  expect(document.activeElement).toBe(element);
  expect(marked('is-pinned')).toEqual(['a']);
  expect(marked('is-framed')).toEqual(['a']);
  expect(part('a', 'sfg-ring-selected')).not.toBeNull();
  // Outside the edge, since the image covers its inner half.
  expect(childrenOf(part('a', 'sfg-node-body'))[0]).toBe('sfg-node-pin');
  expect(part('a', 'sfg-node-pin').getAttribute('r')).toBe('21');

  // Another one is not there yet; the first then comes for nobody.
  graph.update({ nodes: nodes({ src: B }) });
  await settled();
  expect(shown()).toEqual([]);
  expect(marked('is-framed')).toEqual([]);
  images.load(B);
  await drawn();
  graph.update({ nodes: nodes({ src: B, opacity: 0.5 }) });
  await settled();
  expect(part('a').getAttribute('opacity')).toBe('0.5');
  expect(images.asked()).toEqual([A, B]);

  graph.unpin('a');
  graph.select(null);
  element.blur();
  // It moves a little when it is let go.
  await settled();
  const at = places();
  graph.update({ nodes: nodes() });
  await settled();
  expect(part('a', 'sfg-node-body')).toBeNull();
  expect(shown()).toEqual([]);
  expect(places()).toEqual(at);
});

it('do nothing when they come too late', async () => {
  const { graph } = await show([
    { id: 'a', image: { src: A } },
    { id: 'b', image: { src: B } },
  ]);
  graph.update({ nodes: [{ id: 'b', image: { src: B } }] });
  await settled();
  const page = document.body.innerHTML;
  // Its node is gone.
  images.load(A);
  await drawn();
  expect(document.body.innerHTML).toBe(page);
  // The graph goes before the frame that would draw it, and before a failure.
  images.load(B);
  graph.destroy();
  images.load(B);
  images.fail(B);
  await drawn();
  expect(shown()).toEqual([]);
});

it('reach the browser only by an address of the right kind', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const evil = [
    'javascript:alert(1)',
    ' \u0001JaVa\nScRiPt:alert(1)',
    'blob:https://bad.example/1',
    'file:///bad.example',
    'data:text/html,bad.example',
    `https://[bad.example/${'x'.repeat(100_000)}`,
    ...['', '  ', '#'],
    { toString: () => 'https://bad.example/x.png' },
  ];
  const { graph } = await show(
    evil.map((src, i) => ({
      id: `n${i}`,
      image: { src },
    })) as unknown as GraphNode[],
  );
  graph.update({ settings: {} });
  await settled();
  expect(images.asked()).toEqual([]);
  expect(shown()).toEqual([]);
  expect(document.body.innerHTML).not.toMatch(/bad\.example|javascript/i);
  expect(warned.mock.calls).toEqual([
    [
      'sirdar-force-graph: 10 nodes have a shape, shape3D or image that cannot be used',
    ],
  ]);
});
