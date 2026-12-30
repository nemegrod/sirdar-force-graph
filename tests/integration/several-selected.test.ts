/** Several nodes in 2D: selecting them with Shift, and moving them together. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphOptions } from '../../src/core/index.js';
import { setReducedMotion } from '../helpers/setup.js';
import { bakery } from '../helpers/graphs.js';
import {
  at,
  closeAll,
  hold,
  marked,
  mouse,
  names,
  node,
  open,
  pause,
  places,
  press,
  release,
  settle,
  svg,
  zoomTo,
} from '../helpers/page.js';

afterEach(closeAll);

const ringed = () => marked('is-selected');
const pinned = () => marked('is-pinned');
const several = (max = 5, options: Partial<GraphOptions> = {}) =>
  open({ settings: { selection: { max } }, ...options });

/** A press that stays, with Shift, and the click a browser then sends. */
async function shiftClick(target: Element, detail = 1) {
  const shift = { shiftKey: true, detail };
  mouse('mousedown', target, 100, 100, { ...shift, buttons: 1 });
  mouse('mouseup', target, 100, 100, shift);
  mouse('click', target, 100, 100, shift);
  await pause();
  await settle();
}

const escape = () =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );

const GROUP = ['Cooler', 'Mixer', 'Oven'];
const placesOf = (group: readonly string[]) => group.map((name) => at(name));
/** Each has moved this far, in the space of the graph. */
function expectMoved(
  group: readonly string[],
  from: readonly (readonly [number, number])[],
  dx: number,
  dy: number,
) {
  group.forEach((name, index) => {
    const [x, y] = from[index]!;
    expect(at(name)[0], name).toBeCloseTo(x + dx);
    expect(at(name)[1], name).toBeCloseTo(y + dy);
  });
}

describe('a click with Shift', () => {
  it('adds a node or takes it out, and leaves the background alone', async () => {
    const { graph } = await several();
    const selected = () => graph.state().selected.map(({ id }) => id);
    await press(node('Mixer'));
    await shiftClick(node('Oven'));
    await shiftClick(node('Cooler'));
    expect(selected()).toEqual(['mixer', 'oven', 'cooler']);
    expect(ringed()).toEqual(GROUP);
    expect(document.querySelectorAll('.sfg-ring-selected')).toHaveLength(3);

    await shiftClick(svg());
    await shiftClick(document.querySelector('path.sfg-link')!);
    expect(ringed()).toEqual(GROUP);

    await shiftClick(node('Oven'));
    expect(selected()).toEqual(['mixer', 'cooler']);
    await press(node('Mixer'));
    expect(ringed()).toEqual(['Mixer']);
    await press(svg());
    expect(ringed()).toEqual([]);
  });

  it('counts twice in a double-click, which expands nothing', async () => {
    const { graph } = await several();
    graph.focus('mixer');
    await settle();
    const shown = names();
    const expand = async () => {
      await shiftClick(node('Bakery'), 1);
      await shiftClick(node('Bakery'), 2);
      mouse('dblclick', node('Bakery'), 100, 100, {
        detail: 2,
        shiftKey: true,
      });
      await settle();
    };
    await expand();
    expect(names()).toEqual(shown);
    expect(ringed()).toEqual([]);

    // One node at a time: Shift alters nothing.
    graph.update({ settings: {} });
    await expand();
    expect(names()).toContain('trolley');
    expect(ringed()).toEqual(['Bakery']);
  });

  it('is a plain click when one node can be selected', async () => {
    const { graph } = await open();
    await shiftClick(node('Mixer'));
    await shiftClick(node('Oven'));
    expect(ringed()).toEqual(['Oven']);
    await shiftClick(svg());
    expect(ringed()).toEqual([]);
    expect(graph.state().notice).toBeNull();
  });
});

describe('dragging one of several selected nodes', () => {
  /** The three nodes, one of them pinned, at 100 %. */
  async function ready(options: Partial<GraphOptions> = {}) {
    const made = await several(5, options);
    // The simulated page does not turn px into places at another zoom.
    zoomTo(1);
    made.graph.pin('cooler');
    made.graph.selectNodes(['mixer', 'oven', 'cooler']);
    await settle();
    return { ...made, from: placesOf(GROUP) };
  }

  it('moves them all by one offset and pins each, as one change', async () => {
    const onChange = vi.fn();
    const { graph, from } = await ready({ onChange });
    const others = [...places()].filter(([name]) => !GROUP.includes(name));
    onChange.mockClear();

    hold('Oven', 60, -40);
    expectMoved(GROUP, from, 60, -40);
    expect(svg().classList.contains('is-dragging')).toBe(true);
    // A node on the move is not pinned where it happens to be.
    graph.pin('mixer');
    expect(pinned()).toEqual(['Cooler']);
    await release(60, -40);

    expectMoved(GROUP, from, 60, -40);
    expect(pinned()).toEqual(GROUP);
    expect(ringed()).toEqual(GROUP);
    expect(onChange).toHaveBeenCalledTimes(1);
    for (const [name, place] of others) expect(places().get(name)).toBe(place);
  });

  it('keeps them together while the layout runs around them', async () => {
    setReducedMotion(false);
    const { from } = await ready();
    const before = places();
    hold('Mixer', 200, 160);
    // Linked to them, and so pulled along.
    await vi.waitFor(() =>
      expect(places().get('Machine')).not.toBe(before.get('Machine')),
    );
    expectMoved(GROUP, from, 200, 160);
    await release(200, 160);
    await pause(100);
    expectMoved(GROUP, from, 200, 160);
    expect(pinned()).toEqual(GROUP);
  });

  it('puts all back on Escape, and does nothing without a movement', async () => {
    const { from } = await ready();
    hold('Oven', 60, 40);
    escape();
    expectMoved(GROUP, from, 0, 0);
    await release(90, 90);
    mouse('click', node('Oven'), 190, 190);
    expectMoved(GROUP, from, 0, 0);
    expect(pinned()).toEqual(['Cooler']);
    expect(ringed()).toEqual(GROUP);

    await press(node('Oven'), 3);
    expectMoved(GROUP, from, 0, 0);
    expect(pinned()).toEqual(['Cooler']);
    // It is a click after all.
    expect(ringed()).toEqual(['Oven']);
  });

  it('drops all where they are when the release is lost', async () => {
    const { from } = await ready();
    hold('Oven', 60, 40);
    window.dispatchEvent(new Event('blur'));
    await settle();
    mouse('mousemove', window, 400, 300, { buttons: 1 });
    expectMoved(GROUP, from, 60, 40);
    expect(pinned()).toEqual(GROUP);
  });

  it.each([
    ['is hidden', { isVisible: ({ id }: { id: string }) => id !== 'mixer' }],
    [
      'is gone from the data',
      {
        nodes: bakery().nodes.filter(({ id }) => id !== 'mixer'),
        links: bakery().links.filter(
          ({ source, target }) => source !== 'mixer' && target !== 'mixer',
        ),
      },
    ],
  ])('lets go of all when another of them %s', async (_, change) => {
    const { graph, from } = await ready();
    hold('Oven', 60, 40);
    const drop = vi.fn();
    graph.subscribe(drop);
    graph.update(change);
    await settle();
    expect(node('Mixer')).toBeUndefined();
    expect(svg().classList.contains('is-dragging')).toBe(false);
    const rest = ['Cooler', 'Oven'];
    expectMoved(['Cooler'], [from[0]!], 0, 0);
    drop.mockClear();
    await release(90, 90);
    expect(drop).not.toHaveBeenCalled();
    expect(pinned()).toEqual(['Cooler']);
    expect(ringed()).toEqual(rest);
  });

  it('moves a node alone that is not selected with them', async () => {
    const { from } = await ready();
    const [x, y] = at('scale');
    hold('scale', 60, 40);
    await release(60, 40);
    expect(at('scale')[0]).toBeCloseTo(x + 60);
    expect(at('scale')[1]).toBeCloseTo(y + 40);
    expectMoved(GROUP, from, 0, 0);
    expect(pinned()).toEqual(['Cooler', 'scale']);
    expect(ringed()).toEqual(GROUP);
  });
});
