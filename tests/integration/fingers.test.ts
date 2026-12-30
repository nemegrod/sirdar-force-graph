/** Fingers on the 2D graph: the outcome is that of the mouse. */
import { afterEach, expect, it, vi } from 'vitest';
import { breakOff, land, lift, move } from '../helpers/fingers.js';
import {
  at,
  camera,
  closeAll,
  marked,
  mouse,
  names,
  node,
  open,
  pause,
  settle,
  settled,
  svg,
  tooltip,
  zoomTo,
} from '../helpers/page.js';

afterEach(closeAll);

const ringed = () => marked('is-selected');
const pinned = () => marked('is-pinned');

/** Where a node is in the window. */
function middle(name: string) {
  const { x, y, k } = camera();
  const [nx, ny] = at(name);
  return { x: x + k * nx, y: y + k * ny };
}
/** On the node, or beside it by some px. */
function landOn(id: number, name: string, target: Element = node(name)) {
  const { x, y } = middle(name);
  land(id, target, x, y);
  return { x, y };
}
const calm = async () => {
  // `d3-drag` takes clicks away until the next timer.
  await pause(5);
  await settle();
};
async function tap(name: string) {
  landOn(1, name);
  lift(1);
  await calm();
}
async function twoFingerTap(name: string) {
  landOn(1, name);
  land(2, svg(), 5, 5);
  lift(1);
  lift(2);
  await calm();
}
function expectAt(name: string, [x, y]: readonly [number, number]) {
  expect(at(name)[0]).toBeCloseTo(x);
  expect(at(name)[1]).toBeCloseTo(y);
}

it('selects by a tap, on the node or close to it, and clears', async () => {
  const onSelect = vi.fn();
  await open({ onSelect });
  await tap('Mixer');
  expect(ringed()).toEqual(['Mixer']);
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(tooltip()).toBeNull();
  expect(marked('is-hovered')).toEqual([]);

  land(1, svg(), 2, 2);
  lift(1);
  await calm();
  expect(ringed()).toEqual([]);

  // At the edge of the graph, where no other is nearer.
  const left = names().sort((a, b) => at(a)[0] - at(b)[0])[0]!;
  const { x, y } = middle(left);
  const reach =
    camera().k *
    Number(node(left).querySelector('.sfg-node-shape')?.getAttribute('r') ?? 0);
  land(1, svg(), x - reach - 11, y);
  lift(1);
  await calm();
  expect(ringed()).toEqual([left]);
});

it('expands by a double tap', async () => {
  const { graph } = await open();
  graph.focus('mixer');
  await settled();
  expect(names()).not.toContain('trolley');
  await tap('Bakery');
  await tap('Bakery');
  expect(names()).toContain('trolley');
});

it('asks for the menu once by a long press, and does not select', async () => {
  const onNodeMenu = vi.fn();
  await open({ onNodeMenu });
  const from = landOn(1, 'Oven');
  await pause(550);
  node('Oven').dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
  );
  lift(1);
  await calm();
  expect(onNodeMenu).toHaveBeenCalledTimes(1);
  expect(onNodeMenu.mock.calls[0]).toEqual([
    expect.objectContaining({ id: 'oven' }),
    from,
    { inSelection: false },
  ]);
  expect(ringed()).toEqual([]);
});

it('moves a node and pins it, or all that two fingers have selected', async () => {
  const { graph } = await open({ settings: { selection: { max: 3 } } });
  zoomTo(1);
  const oven = at('Oven');
  const { x, y } = landOn(1, 'Oven');
  move(1, x + 40, y + 20);
  move(1, x + 60, y - 40);
  lift(1);
  await calm();
  expectAt('Oven', [oven[0] + 60, oven[1] - 40]);
  expect(pinned()).toEqual(['Oven']);
  expect(ringed()).toEqual([]);

  const group = ['Cooler', 'Mixer', 'scale'];
  for (const name of group) await twoFingerTap(name);
  expect(ringed()).toEqual(group);
  await twoFingerTap('Oven');
  expect(graph.state().notice?.kind).toBe('selectionFull');
  const before = group.map(at);
  const from = landOn(1, 'Mixer');
  move(1, from.x + 30, from.y + 30);
  lift(1);
  await calm();
  group.forEach((name, index) =>
    expectAt(name, [before[index]![0] + 30, before[index]![1] + 30]),
  );
  expect(pinned()).toEqual([...group, 'Oven'].sort());
});

it.each([
  ['a second finger lands', () => land(2, svg(), 5, 5)],
  ['the system breaks off', () => breakOff(1)],
  ['the window is left', () => window.dispatchEvent(new Event('blur'))],
])('puts a node back unpinned when %s', async (_, end) => {
  await open();
  zoomTo(1);
  const oven = at('Oven');
  const { x, y } = landOn(1, 'Oven');
  move(1, x + 60, y);
  expect(at('Oven')[0]).toBeCloseTo(oven[0] + 60);
  end();
  await calm();
  expectAt('Oven', oven);
  expect(pinned()).toEqual([]);
  expect(svg().classList.contains('is-dragging')).toBe(false);
});

it('pans with one finger, and pans and zooms with two', async () => {
  await open();
  zoomTo(1);
  const before = camera();
  land(1, svg(), 5, 5);
  move(1, 45, 25);
  lift(1);
  await calm();
  expect(camera()).toEqual({ x: before.x + 40, y: before.y + 20, k: 1 });

  const { x, y } = landOn(1, 'Oven');
  land(2, svg(), x + 100, y);
  move(2, x + 120, y);
  const start = camera();
  const held = (x + 60 - start.x) / start.k;
  move(2, x + 240, y);
  expect(camera().k).toBeCloseTo(2);
  // What was between the fingers still is.
  expect(camera().x + camera().k * held).toBeCloseTo(x + 120);
  move(2, x + 9000, y);
  expect(camera().k).toBe(4);
  lift(1);
  lift(2);
  await calm();
  expect(ringed()).toEqual([]);
  expect(pinned()).toEqual([]);
});

it('pins nothing when the graph goes while a node is dragged', async () => {
  const onChange = vi.fn();
  const { graph } = await open({ onChange });
  const { x, y } = landOn(1, 'Oven');
  move(1, x + 60, y);
  onChange.mockClear();
  graph.destroy();
  lift(1);
  await calm();
  expect(graph.state().anyPinned).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
});

it('leaves nothing behind when the graph goes during a pan', async () => {
  const onSelect = vi.fn();
  const { graph } = await open({ onSelect });
  land(1, svg(), 5, 5);
  move(1, 45, 25);
  // While a pan runs, the page gets no movement of the mouse.
  const free = () => mouse('mousemove', window);
  expect(free()).toBe(false);
  graph.destroy();
  expect(free()).toBe(true);
  expect(onSelect).not.toHaveBeenCalled();
});

it('puts a pinned node back where it was, still pinned', async () => {
  await open();
  zoomTo(1);
  const first = landOn(1, 'Oven');
  move(1, first.x + 40, first.y);
  lift(1);
  await calm();
  const place = at('Oven');

  const { x, y } = landOn(1, 'Oven');
  move(1, x + 60, y + 30);
  land(2, svg(), 5, 5);
  await calm();
  expectAt('Oven', place);
  expect(pinned()).toEqual(['Oven']);
});

it('pans from close beside a node, where a tap would mean it', async () => {
  await open();
  zoomTo(1);
  const left = names().sort((a, b) => at(a)[0] - at(b)[0])[0]!;
  const place = at(left);
  const before = camera();
  const { x, y } = middle(left);
  const radius = Number(
    node(left).querySelector('.sfg-node-shape')!.getAttribute('r'),
  );
  land(1, svg(), x - radius - 8, y);
  move(1, x - radius - 48, y);
  lift(1);
  await calm();
  expect(camera().x).toBeCloseTo(before.x - 40);
  expectAt(left, place);
  expect(pinned()).toEqual([]);
});

it('pins nothing when the node goes while it is dragged', async () => {
  const { graph } = await open();
  const { x, y } = landOn(1, 'Oven');
  move(1, x + 60, y);
  graph.update({ isVisible: ({ id }) => id !== 'oven' });
  await settled();
  move(1, x + 90, y);
  lift(1);
  await calm();
  expect(names()).not.toContain('Oven');
  expect(graph.state().anyPinned).toBe(false);
});
