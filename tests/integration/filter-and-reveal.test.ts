import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphNode } from '../../src/core/index.js';
import {
  closeAll,
  marked,
  names,
  node,
  open,
  places,
  settle,
  settled,
  transform,
} from '../helpers/page.js';

afterEach(closeAll);

const noSquares = ({ shape }: GraphNode) => shape !== 'square';
const without =
  (...ids: string[]) =>
  ({ id }: GraphNode) =>
    !ids.includes(id);

describe('the filter of the application', () => {
  it('limits nodes and links, and moves nothing in the force layout', async () => {
    const { graph } = await open();
    const before = places();
    const seen = transform();
    const { links } = graph.state();

    graph.update({ isVisible: noSquares });
    await settled();
    expect(names()).not.toContain('Machine');
    expect(graph.state().nodes).toEqual({ shown: 9, all: 12 });
    expect(graph.state().links.shown).toBeLessThan(links.shown);
    expect(document.querySelectorAll('path.sfg-link')).toHaveLength(
      graph.state().links.shown,
    );
    for (const [name, place] of places()) expect(place).toBe(before.get(name));

    graph.update({ isVisible: undefined });
    await settled();
    expect(places()).toEqual(before);
    expect(transform()).toBe(seen);
  });

  it('keeps a link away and leaves its ends neighbours', async () => {
    const { graph } = await open({
      isLinkVisible: ({ target }) => target !== 'bakery',
    });
    expect(graph.state().links.shown).toBe(graph.state().links.all - 2);
    graph.focus('bakery');
    await settled();
    expect(names()).toEqual(['Bakery', 'Mixer', 'Room', 'trolley']);
  });

  it('ends no focus, and choosing works within it', async () => {
    const { graph } = await open();
    graph.focus('mixer');
    graph.select('oven');
    graph.highlight('cooler');
    await settled();

    graph.update({ isVisible: without('mixer', 'cooler') });
    await settled();
    expect(names()).toEqual(['Bakery', 'Machine', 'Oven']);
    expect(graph.state()).toMatchObject({
      focus: { away: 'filtered', filteredMembers: 1 },
      selection: { id: 'oven' },
      highlight: { id: 'cooler' },
    });
    graph.expand('bakery');
    await settled();
    expect(names()).toEqual(['Bakery', 'Machine', 'Oven', 'Room', 'trolley']);
    graph.focus('cooler');
    expect(graph.state().focus?.node.id).toBe('mixer');

    graph.update({ isVisible: undefined });
    await settled();
    expect(names()).toContain('Mixer');
    expect(marked('is-highlighted')).toEqual(['Cooler']);
  });

  it('says why a node is away, in its own words when it gives some', async () => {
    const { graph } = await open({
      isVisible: noSquares,
      whyHidden: ({ id }) => (id === 'Room' ? ['Rooms are off', 'Old'] : []),
    });
    const why = (id: string) => graph.node(id)!.reasons;
    expect(why('Room')).toEqual([
      { kind: 'filtered', text: 'Rooms are off' },
      { kind: 'filtered', text: 'Old' },
    ]);
    expect(why('Machine')).toHaveLength(1);
    graph.remove('spare');
    expect(why('spare').map(({ kind }) => kind)).toEqual(['removed']);
    expect(why('oven')).toEqual([]);
  });

  it('is asked again only for another filter or new data', async () => {
    const isVisible = vi.fn(noSquares);
    const { graph } = await open({ isVisible });
    expect(isVisible).toHaveBeenCalledTimes(12);
    graph.focus('mixer');
    graph.hide('oven');
    graph.update({ settings: {}, isVisible });
    await settle();
    expect(isVisible).toHaveBeenCalledTimes(12);
  });

  it('says so when it keeps every node away', async () => {
    const { graph } = await open();
    const seen = transform();
    const before = places();
    graph.update({ isVisible: () => false });
    await settle();
    expect(names()).toEqual([]);
    expect(graph.state().message).toBe('nothingShown');
    graph.update({ isVisible: () => true });
    await settled();
    expect(places()).toEqual(before);
    expect(transform()).toBe(seen);
  });

  it('fits the graph when nodes without a place are the first to come back', async () => {
    const { graph } = await open();
    graph.update({ isVisible: () => false });
    await settle();
    graph.setLayout('radial');
    await settle();
    graph.zoomIn();
    const seen = transform();
    graph.update({ isVisible: undefined });
    await settled();
    expect(node('Mixer')).toBeDefined();
    expect(transform()).not.toBe(seen);
  });
});

describe('"Show it" through the core, without a search card', () => {
  const isVisible = without('oven');

  it('finds the node and tells why it is away', async () => {
    const { graph } = await open({ isVisible });
    expect(graph.search('ove').matches.map(({ id }) => id)).toEqual(['oven']);
    graph.highlight('oven');
    await settled();
    expect(graph.node('oven')).toMatchObject({ shown: false, canShow: false });
    graph.show('oven');
    await settled();
    expect(names()).not.toContain('Oven');
  });

  it('asks the application in the same call, and shows the node at once', async () => {
    const { graph } = await open({
      isVisible,
      onReveal: () => graph.update({ isVisible: undefined }),
    });
    graph.highlight('oven');
    await settled();
    const listener = vi.fn(() => graph.state().nodes.shown);
    graph.subscribe(listener);
    graph.show('oven');
    await settled();
    expect(listener.mock.results[0]!.value).toBe(12);
    expect(marked('is-highlighted')).toEqual(['Oven']);
  });

  it('shows it when the filter yields later, and not before', async () => {
    const onReveal = vi.fn();
    const { graph } = await open({ isVisible, onReveal });
    graph.highlight('oven');
    graph.show('oven', { focus: true });
    await settled();
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(graph.state().focus).toBeNull();
    expect(names()).not.toContain('Oven');
    graph.update({ isVisible: undefined });
    await settled();
    expect(graph.state().focus!.node.id).toBe('oven');
  });
});
