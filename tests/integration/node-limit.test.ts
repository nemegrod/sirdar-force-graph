import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphOptions } from '../../src/core/index.js';
import { LayoutEngine } from '../../src/core/stage/layout-engine.js';
import { fakeGraph3D, offerWebGL2 } from '../helpers/fake-stage-3d.js';
import { fifty } from '../helpers/graphs.js';
import {
  at,
  closeAll,
  doubleClick,
  make,
  names,
  node,
  open,
  press,
  settle,
  settled,
  transform,
  wheel,
} from '../helpers/page.js';
import { LOADED } from '../helpers/setup.js';

afterEach(() => {
  closeAll();
  vi.restoreAllMocks();
});

const limited = (
  options: Partial<GraphOptions> = {},
): Partial<GraphOptions> => ({
  ...fifty(),
  settings: { sliders: { limit: { normal: 20 } } },
  ...options,
});
const span = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => `n${first + i}`);

describe('a graph with a node limit', () => {
  it('shows the first nodes, tells how many it leaves out, and why', async () => {
    const onChange = vi.fn();
    const { graph } = make(limited({ onChange }));
    // At once, before anything is drawn.
    expect(graph.state()).toMatchObject({
      nodes: { shown: 20, all: 50 },
      limit: { nodes: 20, over: 30 },
      expansion: null,
      hidden: 0,
    });
    await vi.waitFor(() => expect(graph.state().drawn).toBe(true), {
      timeout: 20000,
    });
    await settled();
    expect(names()).toEqual(span(0, 19).sort());
    expect(graph.node('n30')).toMatchObject({
      reasons: [{ kind: 'limit', text: 'Over the limit' }],
      canShow: true,
    });

    onChange.mockClear();
    graph.setLimit(30);
    await settled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(names()).toHaveLength(30);
    graph.show('n45');
    await settled();
    expect(names()).toContain('n45');
    expect(graph.state().limit).toEqual({ nodes: 30, over: 20 });
  });

  it('follows the order of the nodes and the setting', async () => {
    const { nodes, links } = fifty();
    const { graph } = await open(limited());
    graph.update({ nodes: nodes.toReversed() });
    await settled();
    expect(names()).toEqual(span(30, 49).sort());

    graph.setLimit(25);
    graph.update({ settings: undefined });
    expect(graph.state()).toMatchObject({ limit: null, nodes: { shown: 50 } });
    // Another order while there is no limit counts once there is one.
    graph.update({ nodes, links });
    graph.update({ settings: { sliders: { limit: { normal: 3 } } } });
    await settled();
    expect(names()).toEqual(span(0, 2));
  });

  it('places a node that comes in beside its neighbour', async () => {
    const placed = vi.spyOn(LayoutEngine.prototype, 'placeAround');
    const { graph } = await open(limited());
    const before = at('n13');
    graph.remove('n19');
    graph.show('n40');
    await settled();
    expect(placed.mock.calls).toEqual([['n13', ['n40']]]);
    expect(at('n13')).toEqual(before);
  });

  it('asks before an expansion passes it, and does what is answered', async () => {
    const { graph } = await open(limited());
    const drawn = names();
    graph.open({ kind: 'layout' });
    await doubleClick('n12');
    expect(graph.state().expansion).toBeNull();
    // The first press only closed the menu; this one is a double-click.
    await doubleClick('n13');
    const { expansion } = graph.state();
    expect(expansion).toEqual({
      node: { id: 'n13' },
      adds: 10,
      fits: 10,
      hides: 10,
    });
    expect(names()).toEqual(drawn);

    graph.answerExpansion('cancel');
    expect(graph.state()).toMatchObject({ expansion: null, hidden: 0 });
    graph.expand('n13');
    graph.answerExpansion('makeRoom');
    await settled();
    expect(graph.state()).toMatchObject({
      expansion: null,
      hidden: 10,
      nodes: { shown: 20 },
      limit: { nodes: 20, over: 20 },
    });
    expect(names()).toEqual(expect.arrayContaining(span(40, 49)));

    graph.bringAllBack();
    expect(graph.state()).toMatchObject({ hidden: 0, nodes: { shown: 20 } });
    graph.expand('n0');
    expect(graph.state().expansion).not.toBeNull();
    graph.answerExpansion('focus');
    await settled();
    expect(graph.state().focus?.node.id).toBe('n0');
  });

  it('counts anew whom an expansion hides when the selection is another', async () => {
    const { graph } = await open(
      limited({ settings: { sliders: { limit: { normal: 14 } } } }),
    );
    graph.expand('n13');
    expect(graph.state().expansion).toMatchObject({ fits: 10 });
    for (const id of span(4, 12)) graph.remove(id);
    graph.setLimit(5);
    graph.expand('n13');
    expect(graph.state().expansion).toMatchObject({ fits: 3, hides: 3 });
    graph.select('n2');
    graph.expand('n13');
    expect(graph.state().expansion).toMatchObject({ fits: 2, hides: 2 });
  });

  it('gives up the question at a press, a wheel turn, new data or an open part', async () => {
    const { graph } = await open(limited());
    const ask = async () => {
      graph.expand('n13');
      await settle();
      expect(graph.state().expansion).not.toBeNull();
    };
    const given = () => expect(graph.state().expansion).toBeNull();

    graph.open({ kind: 'search' });
    await ask();
    expect(graph.state().open).toBeNull();
    // The press does nothing else.
    await press(node('n5'));
    given();
    expect(graph.state().selection).toBeNull();

    await ask();
    const seen = transform();
    wheel(-200, { clientX: 100, clientY: 100 });
    given();
    expect(transform()).toBe(seen);
    await settle();
    wheel(-200, { clientX: 100, clientY: 100 });
    expect(transform()).not.toBe(seen);

    await ask();
    graph.open({ kind: 'settings' });
    given();
    await ask();
    graph.update({ nodes: [...fifty().nodes, { id: 'n50' }] });
    given();
    await ask();
    graph.update({ isVisible: ({ id }) => id !== 'n47' });
    given();
    await ask();
    graph.close();
    given();
    graph.answerExpansion('makeRoom');
    expect(graph.state().hidden).toBe(0);
  });

  it('is the same in 3D', async () => {
    offerWebGL2();
    const { load3D, stages } = fakeGraph3D();
    const { graph } = await open(limited({ load3D }));
    graph.switchTo('3d');
    await vi.waitFor(() => expect(graph.state().mode).toBe('3d'), LOADED);
    await settle();
    const [stage] = stages;
    const last = () => stage!.inputs.at(-1)!;
    expect([...last().view.shownNodes]).toEqual(span(0, 19));

    stage!.callbacks.dispatch({ type: 'expandNode', node: 'n13' });
    await settle();
    expect(last().menuOpen).toBe(true);
    stage!.callbacks.onCloseMenu();
    await settle();
    expect(last().menuOpen).toBe(false);
    expect(graph.state().expansion).toBeNull();
  });
});

it('without a limit nothing is left out or asked', async () => {
  const { graph } = await open(fifty());
  graph.setLimit(5);
  graph.hide('n40');
  graph.expand('n13');
  graph.answerExpansion('makeRoom');
  expect(graph.state()).toMatchObject({
    limit: null,
    expansion: null,
    nodes: { shown: 50, all: 50 },
  });
});
