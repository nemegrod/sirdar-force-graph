/** Matching, order and limit of the search. */
import { describe, expect, it } from 'vitest';
import { buildGraph } from '../../src/core/data/build-graph.js';
import { searchNodes } from '../../src/core/data/search-nodes.js';
import type { GraphNode } from '../../src/core/index.js';

const graph = (nodes: GraphNode[]) => buildGraph(nodes, []).graph;
const found = (nodes: GraphNode[], text: string, limit = 50) =>
  searchNodes(graph(nodes), text, limit);

describe('the search', () => {
  const nodes: GraphNode[] = [
    { id: 'a', label: 'Item 10' },
    { id: 'b', label: 'Item 2' },
    { id: 'c', label: 'An item' },
    { id: 'k', label: 'Kiln', searchTerms: ['Brennofen'] },
    { id: 'unnamed-item' },
    { id: 'item-id', label: 'Oven', caption: 'item', group: 'item' },
  ];

  it('takes beginnings first, then by label with numbers by value', () => {
    expect(found(nodes, ' ITEM ').matches).toEqual([
      'b',
      'a',
      'c',
      'unnamed-item',
    ]);
  });

  it('finds by a search term, and by the id only as the label', () => {
    expect(found(nodes, 'brenn').matches).toEqual(['k']);
    expect(found(nodes, 'item-id').matches).toEqual([]);
    expect(found(nodes, 'unnamed').matches).toEqual(['unnamed-item']);
  });

  it('counts all and lists as many as asked for', () => {
    expect(found(nodes, 'item', 2)).toEqual({ matches: ['b', 'a'], total: 4 });
    expect(found(nodes, '  ')).toEqual({ matches: [], total: 0 });
  });

  it('orders equal labels by id', () => {
    const same = [
      { id: 'y', label: 'Same' },
      { id: 'x', label: 'Same' },
    ];
    expect(found(same, 'same').matches).toEqual(['x', 'y']);
  });
});
