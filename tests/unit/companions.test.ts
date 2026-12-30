import { describe, expect, it } from 'vitest';
import { NO_FILTER } from '../../src/core/data/filter.js';
import { companionsOf, leftAlone } from '../../src/core/view/companions.js';
import type { ShownBy } from '../../src/core/view/types.js';
import { graphOf, linksOf, sized } from '../helpers/graphs.js';

const weak = (...specs: string[]) =>
  linksOf(...specs).map((link) => ({ ...link, weak: true }));

// The hub with one neighbour for each case of the rule.
const graph = graphOf(
  sized([
    ...weak('hub>Shared', 'hub>Solo', 'other>Shared', 'leaf>Leaf'),
    ...linksOf('hub>leaf', 'hub>pairA', 'hub>pairB', 'hub>looper'),
    ...linksOf('hub>twice', 'hub>anchored', 'pairA>pairB', 'looper>looper'),
    ...linksOf('twice>hub', 'anchored>far', 'x>both', 'y>both'),
    ...weak('far>Far'),
  ]),
);

const state = (part: Partial<ShownBy> = {}): ShownBy => ({
  focus: null,
  hidden: new Set(),
  removed: new Set(),
  over: new Set(),
  filter: NO_FILTER,
  ...part,
});
const goWith = (node: string, by = state()) =>
  [...companionsOf(graph, by, node)].sort();

describe('which neighbours go with a node', () => {
  it('takes those that link to nothing else that is shown', () => {
    // Stay: the pair (linked to each other), Shared (the target of another weak
    // link) and anchored (a further link). Go: leaf (only its own weak link
    // besides), the loop, the parallel links, and the target of no other link.
    expect(goWith('hub')).toEqual(['Solo', 'leaf', 'looper', 'twice']);
  });

  it('ignores a link to a node that is not shown, for any reason', () => {
    const withAnchored = ['Solo', 'anchored', 'leaf', 'looper', 'twice'];
    for (const by of [
      state({ filter: { nodes: new Map([['far', []]]), links: new Set() } }),
      state({ hidden: new Set(['far']) }),
      state({ removed: new Set(['far']) }),
    ]) {
      expect(goWith('hub', by)).toEqual(withAnchored);
    }
    // A neighbour that is not shown itself cannot go.
    expect(goWith('hub', state({ hidden: new Set(['leaf']) }))).toEqual([
      'Solo',
      'looper',
      'twice',
    ]);
  });

  it('counts a link that the filter keeps away', () => {
    const link = graph.links.find(({ target }) => target === 'far')!;
    const filter = { nodes: new Map(), links: new Set([link.id]) };
    expect(goWith('hub', state({ filter }))).not.toContain('anchored');
  });

  it('judges the neighbours of several removed nodes together', () => {
    expect(goWith('x')).toEqual([]);
    const removed = ['x', 'y'];
    const by = state({ removed: new Set(removed) });

    expect(leftAlone(graph, by, removed)).toEqual(['both']);
    expect(leftAlone(graph, state(), [])).toEqual([]);
  });
});
