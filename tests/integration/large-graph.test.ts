import { afterEach, expect, it, vi } from 'vitest';
import { largeGraph } from '../helpers/graphs.js';
import { closeAll, nodes, open, settle } from '../helpers/page.js';

afterEach(closeAll);

it('draws and filters 3,000 nodes and 10,000 links', async () => {
  const onFail = vi.fn();
  const { graph } = await open({ ...largeGraph(3000, 10000), onFail });
  expect(nodes()).toHaveLength(3000);
  expect(graph.state().links.shown).toBe(10000);

  graph.update({ isVisible: ({ group }) => group !== 'g0' });
  await settle();
  expect(nodes()).toHaveLength(graph.state().nodes.shown);
  expect(graph.state().nodes.shown).toBeLessThan(3000);
  graph.update({ isVisible: undefined });
  await settle();
  expect(nodes()).toHaveLength(3000);
  expect(onFail).not.toHaveBeenCalled();
}, 120_000);
