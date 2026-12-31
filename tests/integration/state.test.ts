import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphState } from '../../src/core/index.js';
import { bakery } from '../helpers/graphs.js';
import {
  at,
  camera,
  closeAll,
  make,
  names,
  node,
  open,
  press,
  settle,
  settled,
  svg,
} from '../helpers/page.js';

afterEach(closeAll);

describe('the state', () => {
  it('is told once per change, and not without one', async () => {
    const onChange = vi.fn<(state: GraphState) => void>();
    const onSelect = vi.fn();
    const { graph } = await open({ onChange, onSelect });
    const listener = vi.fn();
    const end = graph.subscribe(listener);
    onChange.mockClear();

    graph.select('oven');
    expect(graph.state().selection?.id).toBe('oven');
    expect(onChange).not.toHaveBeenCalled();
    await settle();
    expect(onChange.mock.calls).toEqual([[graph.state()]]);
    const { selection } = graph.state();
    expect(onSelect.mock.calls).toEqual([[selection, [selection]]]);
    expect(listener).toHaveBeenCalledTimes(1);

    // Nothing that is told alters: unknown ids, the same again, the camera.
    graph.select('oven');
    graph.select('nothing');
    graph.focus('nothing');
    graph.unpinAll();
    graph.update({});
    graph.zoomIn();
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    end();
    await press(svg());
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenLastCalledWith(null, []);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tells of several selected nodes when their list is another', async () => {
    const onChange = vi.fn();
    const told: string[] = [];
    const { graph } = await open({
      onChange,
      onSelect: (last, selected) =>
        told.push(`${last?.id}: ${selected.map(({ id }) => id).join(' ')}`),
      settings: { selection: { max: 3 } },
    });
    const change = async (run: () => void) => {
      run();
      await settle();
    };
    await change(() => graph.selectNodes(['oven', 'nothing', 'mixer', 'oven']));
    // The last node stays the same, and then the content does.
    await change(() => graph.selectNodes(['cooler', 'mixer']));
    await change(() => graph.selectNodes(['mixer', 'cooler']));
    await change(() => graph.hide('mixer'));
    await change(() => graph.bringAllBack());
    expect(told).toEqual([
      'mixer: oven mixer',
      'mixer: cooler mixer',
      'cooler: mixer cooler',
      'cooler: cooler',
    ]);
    const { selected } = graph.state();
    expect(Object.isFrozen(selected)).toBe(true);
    expect(selected).toEqual([graph.state().selection]);

    // Altered and altered back within one task is no change.
    onChange.mockClear();
    await change(() => {
      graph.select('oven');
      graph.select('cooler');
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(told).toHaveLength(4);

    // More than the maximum: only the notice is told.
    await change(() => graph.selectNodes(['oven', 'mixer', 'cooler', 'spare']));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(graph.state().notice).toMatchObject({ kind: 'selectionFull' });
    expect(told).toHaveLength(4);
  });

  it('keeps a selected node that one update hides only halfway', async () => {
    const { graph } = await open({
      settings: { selection: { max: 3 }, sliders: { limit: { normal: 3 } } },
    });
    graph.selectNodes(['mixer', 'cooler']);
    const { nodes } = bakery();
    graph.update({
      nodes: [{ id: 'new' }, ...nodes],
      isVisible: ({ id }) => id !== 'new',
    });
    expect(graph.state().selected.map(({ id }) => id)).toEqual([
      'mixer',
      'cooler',
    ]);
    graph.update({ isVisible: ({ id }) => id !== 'mixer' });
    expect(graph.state().selection?.id).toBe('cooler');
    expect(graph.state().selected).toHaveLength(1);
  });

  it('gives the application its own objects, and nothing it can alter', async () => {
    const nodes = [{ id: 'a', extra: 1 }];
    const { graph } = await open({ nodes, links: [] });
    graph.select('a');
    expect(graph.state().selection).toBe(nodes[0]);
    expect(graph.node('a')!.node).toBe(nodes[0]);
    expect(Object.isFrozen(graph.state())).toBe(true);
    expect(graph.node('b')).toBeNull();
  });

  it('cannot be altered through what is handed out or was given', async () => {
    const at = { x: 1, y: 2 };
    const strips = { bottom: 40 };
    const nodes = [{ id: 'a' }, { id: 'a' }];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { graph } = await open({ nodes, links: [] });
    graph.open({ kind: 'menu', node: 'a', at });
    graph.reserve(strips);
    graph.collapse('a');
    at.x = 9;
    const state = graph.state();
    expect(state.open).toEqual({ kind: 'menu', node: 'a', at: { x: 1, y: 2 } });
    expect(state.ignored.nodes).toHaveLength(1);
    expect(state.notice).not.toBeNull();
    const frozen = (value: unknown): boolean =>
      typeof value !== 'object' ||
      value === null ||
      // The application's own are neither copied nor frozen.
      (nodes as unknown[]).includes(value) ||
      (Object.isFrozen(value) && Object.values(value).every(frozen));
    expect(frozen(state)).toBe(true);
    expect(frozen(graph.settings())).toBe(true);
    expect(nodes.some(Object.isFrozen)).toBe(false);
    expect(graph.settings()).toBe(graph.settings());
    expect(graph.node('a')).not.toBe(graph.node('a'));
    vi.restoreAllMocks();
  });

  it('answers for one node', async () => {
    const { graph } = await open();
    expect(graph.node('spare')).toMatchObject({
      shown: true,
      reasons: [],
      pinned: false,
      links: 0,
      unavailable: {
        focus: null,
        expand: 'noNeighbours',
        collapse: 'nothingToCollapse',
      },
    });
    graph.hide('spare');
    expect(graph.node('spare')).toMatchObject({
      shown: false,
      canShow: true,
      reasons: [{ kind: 'hidden' }],
      unavailable: { focus: null, expand: 'notShown', collapse: 'notShown' },
    });
  });
});

describe('commands', () => {
  it('of one task are one change, with a filter given among them', async () => {
    const onChange = vi.fn<(state: GraphState) => void>();
    const { graph } = await open({ onChange });
    onChange.mockClear();
    graph.focus('mixer');
    graph.update({ isVisible: ({ shape }) => shape !== 'square' });
    graph.select('oven');
    graph.expand('bakery');
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['Bakery', 'Cooler', 'Mixer', 'Oven', 'trolley']);
  });

  it('given while a change is told become a change of their own', async () => {
    const told: (string | undefined)[] = [];
    const { graph } = await open({
      onChange: ({ selection, highlight }) => {
        told.push(`${selection?.id} ${highlight?.id}`);
        if (highlight === null && selection !== null) {
          graph.highlight(selection.id);
        }
      },
    });
    told.length = 0;
    graph.select('oven');
    await settle();
    expect(told).toEqual(['oven undefined', 'oven oven']);
  });

  it('act on the camera as the graph is drawn then', async () => {
    const { graph } = await open();
    const { k } = camera();
    graph.setLayout('radial');
    graph.zoomOut();
    await settled();
    expect(camera().k).not.toBe(k);
    graph.fit();
    const fitted = camera();
    graph.zoomOut();
    expect(camera().k).toBeCloseTo(fitted.k / 1.25);
    graph.centre('oven');
    await settle();
    const { x, y, k: now } = camera();
    expect(x + now * at('Oven')[0]).toBeCloseTo(500);
    expect(y + now * at('Oven')[1]).toBeCloseTo(350);
    graph.takeFocus();
    expect(svg().contains(document.activeElement)).toBe(true);
  });

  it('set layout, forces and labels', async () => {
    const { graph } = await open();
    graph.setLayout('layered');
    graph.setLinkDistance(9999);
    graph.setRepulsion(-5, false);
    graph.setNodeLabels(false);
    graph.setLinkLabels(true);
    const { linkDistance, repulsion } = graph.settings().sliders;
    expect(graph.state()).toMatchObject({
      layout: 'layered',
      linkDistance: linkDistance.max,
      repulsion: repulsion.min,
      nodeLabels: false,
      linkLabels: true,
    });
    graph.resetLayout();
    expect(graph.state()).toMatchObject({
      layout: 'layered',
      linkDistance: 80,
      repulsion: 300,
    });
    await settled();
    expect(svg().getAttribute('class')).toContain('is-labels-hidden');
  });

  it('starts anew at another normal value, and keeps a choice in the range', async () => {
    const { graph } = await open();
    const give = (linkDistance: object, repulsion = {}) =>
      graph.update({ settings: { sliders: { linkDistance, repulsion } } });
    graph.setLinkDistance(150);
    graph.setRepulsion(500);

    // Another range alone, though it moves what 1x is.
    give({ min: 100 });
    expect(graph.state()).toMatchObject({
      linkDistance: 150,
      repulsion: 500,
      normal: { textSize: 12, linkDistance: 100, repulsion: 300 },
    });
    give({ max: 120 });
    expect(graph.state().linkDistance).toBe(120);

    give({ min: 35, normal: 100, max: 400, step: 50 });
    expect(graph.state()).toMatchObject({ linkDistance: 100, repulsion: 500 });
    graph.setLinkDistance(130);
    expect(graph.state().linkDistance).toBe(150);
    graph.setLinkDistance(1);
    expect(graph.state().linkDistance).toBe(35);
    graph.resetLayout();
    expect(graph.state()).toMatchObject({ linkDistance: 100, repulsion: 300 });
  });
});

describe('insets', () => {
  /** The middle of what is drawn, which a fit puts in the middle. */
  const middle = () => {
    const { x, y, k } = camera();
    const all = names().map(at);
    const mid = (axis: 0 | 1) => {
      const values = all.map((place) => place[axis]);
      return (Math.min(...values) + Math.max(...values)) / 2;
    };
    return { x: x + k * mid(0), y: y + k * mid(1) };
  };

  it('given while the change is told are used by its fit', async () => {
    const { graph } = await open({
      onChange: ({ focus }) =>
        focus === null || graph.settings().insets.top === 300
          ? undefined
          : graph.update({ settings: { insets: { top: 300 } } }),
    });
    graph.focus('bakery');
    await settled();
    const withInset = middle().y;

    graph.showFullGraph();
    graph.update({ onChange: undefined, settings: { insets: { top: 0 } } });
    await settled();
    graph.focus('bakery');
    await settled();
    expect(withInset - middle().y).toBeGreaterThan(100);
  });
});

describe('while it is not ready', () => {
  it('tells what waits, and draws when there is data', async () => {
    const { graph } = make({ status: 'waiting' });
    await settle();
    expect(graph.state()).toMatchObject({ status: 'waiting', drawn: false });
    expect(node('Oven')).toBeUndefined();
    graph.update({ status: 'ready' });
    await settled();
    expect(node('Oven')).toBeDefined();
    // Once drawn, it stays while the application loads again.
    graph.update({ status: 'waiting' });
    await settle();
    expect(graph.state().status).toBe('ready');
    expect(node('Oven')).toBeDefined();
  });
});
