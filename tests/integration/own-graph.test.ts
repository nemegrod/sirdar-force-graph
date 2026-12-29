import { afterEach, expect, it, vi } from 'vitest';
import type { ForceGraphInstance } from '../../src/core/index.js';
import {
  camera,
  closeAll,
  mouse,
  names,
  node,
  open,
  settled,
  wheel,
} from '../helpers/page.js';

afterEach(closeAll);

it('two graphs keep settings, texts and filters of their own', async () => {
  const one = await open({
    settings: { labels: { maxLength: 3 }, zoom: { max: 1 } },
  });
  const two = await open({
    settings: { texts: { graphName: 'Second' } },
    isVisible: ({ shape }) => shape !== 'square',
  });
  const label = (element: Element) =>
    element.querySelector('text.sfg-node-label')!.textContent;
  const graphName = (element: Element) =>
    element.querySelector('svg.sfg-svg')!.getAttribute('aria-label');

  expect([one, two].map(({ graph }) => graph.settings().zoom.max)).toEqual([
    1, 4,
  ]);
  expect(label(one.element)!.endsWith('…')).toBe(true);
  expect(label(two.element)!.endsWith('…')).toBe(false);
  expect([graphName(one.element), graphName(two.element)]).toEqual([
    'Graph',
    'Second',
  ]);
  const { nodes } = one.graph.state();
  expect(nodes.shown).toBe(nodes.all);
  expect(two.graph.state().nodes.shown).toBeLessThan(nodes.all);
});

it('centres the view by command at the zoom in force', async () => {
  const { graph } = await open();
  await settled();
  const centred = () => {
    graph.centreView();
    return camera();
  };
  const first = centred();
  wheel(200, { clientX: 100, clientY: 100 });
  const zoomed = camera();
  const again = centred();
  expect(again.k).toBe(zoomed.k);
  expect([again.x, again.y]).not.toEqual([zoomed.x, zoomed.y]);
  expect(again.k).not.toBe(first.k);
});

it('takes a command given inside an event of the graph', async () => {
  const onFail = vi.fn();
  let graph: ForceGraphInstance | null = null;
  const made = await open({
    onFail,
    onNodeMenu: ({ id }) => {
      graph!.hide(id);
      graph!.fit();
    },
  });
  graph = made.graph as ForceGraphInstance;
  const oven = node('Oven');

  mouse('contextmenu', oven, 100, 100, { button: 2 });
  // Not within the event: the stage is not given a new input there.
  expect(oven.isConnected).toBe(true);
  await settled();

  expect(names()).not.toContain('Oven');
  expect(graph.state().hidden).toBeGreaterThan(0);
  expect(onFail).not.toHaveBeenCalled();
});
