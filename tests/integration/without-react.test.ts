import { afterEach, expect, it, vi } from 'vitest';
import { createForceGraph } from '../../src/core/index.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import { linksOf, smallGraph } from '../helpers/graphs.js';
import { observedElements, LOADED } from '../helpers/setup.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function place() {
  const element = document.createElement('div');
  element.append('own content');
  document.body.append(element);
  return element;
}

const drawn = (element: Element) =>
  vi.waitFor(
    () => expect(element.querySelector('g.sfg-node')).not.toBeNull(),
    LOADED,
  );

const idsIn = (element: Element) =>
  [...element.querySelectorAll('[id]')].map(({ id }) => id);

it('leaves the element as before, and can be made again', async () => {
  const element = place();
  const before = element.outerHTML;
  for (let time = 0; time < 2; time += 1) {
    const graph = createForceGraph(element, smallGraph());
    await drawn(element);
    graph.destroy();
    graph.destroy();
    expect(element.outerHTML).toBe(before);
  }
  expect(observedElements()).toEqual([]);
});

it('leaves the element as before when it ends before the first drawing', async () => {
  const element = place();
  const before = element.outerHTML;
  const graph = createForceGraph(element, {
    ...smallGraph(),
    status: 'waiting',
  });
  await Promise.resolve();
  expect(element.querySelector('svg')).toBeNull();
  graph.destroy();
  graph.update({ status: 'ready' });
  await new Promise((done) => setTimeout(done, 20));
  expect(element.outerHTML).toBe(before);
  expect(observedElements()).toEqual([]);
});

it('takes its listeners off the window', async () => {
  // Gone when removed, or when the signal it was added with has been aborted.
  const listening = new Map<unknown, AbortSignal | undefined>();
  const { addEventListener, removeEventListener } = window;
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (...given: Parameters<typeof addEventListener>) => {
      const options = given[2];
      listening.set(
        given[1],
        typeof options === 'object' ? options.signal : undefined,
      );
      addEventListener.apply(window, given);
    },
  );
  vi.spyOn(window, 'removeEventListener').mockImplementation(
    (...given: Parameters<typeof removeEventListener>) => {
      listening.delete(given[1]);
      removeEventListener.apply(window, given);
    },
  );
  const element = place();
  const graph = createForceGraph(element, smallGraph());
  await drawn(element);
  expect(listening.size).toBeGreaterThan(0);
  graph.destroy();
  const left = [...listening].filter(([, signal]) => signal?.aborted !== true);
  expect(left).toEqual([]);
});

it('shares no id between two graphs, and refers to its own', async () => {
  const [one, two] = [place(), place()];
  createForceGraph(one, smallGraph());
  createForceGraph(two, smallGraph());
  await Promise.all([drawn(one), drawn(two)]);

  const ids = [...idsIn(one), ...idsIn(two)];
  // The keys, the hatch and two arrowheads each.
  expect(ids).toHaveLength(8);
  expect(new Set(ids).size).toBe(8);
  for (const element of [one, two]) {
    const own = idsIn(element);
    const html = element.innerHTML.replaceAll('&quot;', '');
    const references = [...html.matchAll(/url\(#([^)]+)\)/g)].map(
      ([, id]) => id,
    );
    expect(references.length).toBeGreaterThan(0);
    for (const id of references) expect(own).toContain(id);
  }
});

it('makes no style element and writes no style attribute', async () => {
  const setAttribute = vi.spyOn(Element.prototype, 'setAttribute');
  const element = place();
  createForceGraph(element, smallGraph());
  await drawn(element);

  expect(document.querySelector('style')).toBeNull();
  expect(setAttribute.mock.calls.map(([name]) => name)).not.toContain('style');
});

it('draws what can be used, and warns once with counts only', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const nodes: GraphNode[] = [{ id: 'secret' }, { id: 'b' }, { id: 'secret' }];
  const links: GraphLink[] = linksOf('secret>b', 'b>gone', 'gone>b');
  const element = place();
  createForceGraph(element, { nodes, links });
  await drawn(element);

  expect(element.querySelectorAll('g.sfg-node')).toHaveLength(2);
  expect(element.querySelectorAll('path.sfg-link')).toHaveLength(1);
  expect(warn.mock.calls).toEqual([
    [
      'sirdar-force-graph: 1 node and 2 links were ignored; see state().ignored',
    ],
  ]);
});

it('alters nothing of what it is given', async () => {
  const freeze = <T extends object>(items: readonly T[]) =>
    Object.freeze(items.map((item) => Object.freeze(item)));
  const { nodes, links } = smallGraph();
  const element = place();
  createForceGraph(element, { nodes: freeze(nodes), links: freeze(links) });
  await drawn(element);
});

it('draws nothing while the application waits for its data', async () => {
  const element = place();
  createForceGraph(element, { ...smallGraph(), status: 'waiting' });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(element.querySelector('g.sfg-node')).toBeNull();
});

it('can be ended at any moment, and does nothing afterwards', async () => {
  for (const turns of [0, 1, 2, 3, 4, 5]) {
    const onChange = vi.fn();
    const element = place();
    const before = element.outerHTML;
    const graph = createForceGraph(element, { ...smallGraph(), onChange });
    graph.select('hub');
    for (let i = 0; i < turns; i += 1) await Promise.resolve();
    graph.destroy();
    onChange.mockClear();

    graph.select('spare');
    graph.expand('hub');
    graph.update({ nodes: [] });
    graph.open({ kind: 'layout' });
    graph.fit();
    graph.takeFocus();
    graph.subscribe(onChange)();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(element.outerHTML, String(turns)).toBe(before);
    expect(onChange).not.toHaveBeenCalled();
    expect(graph.state().open).toBeNull();
  }
  expect(observedElements()).toEqual([]);
});

it('leaves no timer of a notice behind', async () => {
  const element = place();
  const graph = createForceGraph(element, smallGraph());
  await drawn(element);
  const timers = vi.spyOn(globalThis, 'setTimeout');
  const cleared = vi.spyOn(globalThis, 'clearTimeout');
  graph.collapse('spare');
  const notice = timers.mock.calls.findIndex(([, ms]) => ms === 3000);
  expect(notice).toBeGreaterThanOrEqual(0);
  graph.destroy();
  const { value } = timers.mock.results[notice]!;
  expect(cleared.mock.calls).toContainEqual([value]);
});

it('has the graph and nothing around it', async () => {
  const element = place();
  createForceGraph(element, smallGraph());
  await drawn(element);
  expect(element.querySelector('button, input, a, h1, h2')).toBeNull();
});
