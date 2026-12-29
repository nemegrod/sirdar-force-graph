import { describe, expect, it, vi } from 'vitest';
import { buildGraph } from '../../src/core/data/build-graph.js';
import {
  compareGraphs,
  keepEqual,
  sameContent,
} from '../../src/core/data/compare-graphs.js';
import { readFilter, sameFilter } from '../../src/core/data/filter.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import { graphOf, linksOf } from '../helpers/graphs.js';

const nodes: GraphNode[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const links: GraphLink[] = [
  { id: 'x', source: 'a', target: 'b' },
  { id: 'y', source: 'b', target: 'c' },
];
const { given, graph } = buildGraph(nodes, links);

describe('the filter', () => {
  it('asks once for each node and link, with the objects given', () => {
    const isVisible = vi.fn((node: GraphNode) => node.id !== 'b');
    const isLinkVisible = vi.fn((link: GraphLink) => link.id !== 'y');
    const whyHidden = vi.fn(() => ['Old', '', 'Cold']);
    const filter = readFilter(given, { isVisible, isLinkVisible, whyHidden });

    expect(isVisible.mock.calls).toEqual(nodes.map((node) => [node]));
    expect(isVisible.mock.calls[0]![0]).toBe(nodes[0]);
    expect(isLinkVisible.mock.calls).toEqual(links.map((link) => [link]));
    // Only for what is kept away.
    expect(whyHidden.mock.calls).toEqual([[nodes[1]]]);
    expect([...filter.nodes]).toEqual([['b', ['Old', 'Cold']]]);
    expect([...filter.links]).toEqual([graph.links[1]!.id]);
  });

  it('keeps nothing away without functions, and needs no words', () => {
    expect(readFilter(given, {})).toEqual({
      nodes: new Map(),
      links: new Set(),
    });
    const none = readFilter(given, { isVisible: () => false });
    expect([...none.nodes.values()]).toEqual([[], [], []]);
  });

  it('is compared by its answers', () => {
    const by = (hidden: string, ...words: string[]) =>
      readFilter(given, {
        isVisible: ({ id }) => id !== hidden,
        whyHidden: () => words,
      });
    expect(sameFilter(by('a'), by('a'))).toBe(true);
    expect(sameFilter(by('a'), by('b'))).toBe(false);
    expect(sameFilter(by('a', 'Old'), by('a', 'Cold'))).toBe(false);
    const linkAway = readFilter(given, { isLinkVisible: () => false });
    expect(sameFilter(linkAway, by('none'))).toBe(false);
  });
});

describe('the difference between two graphs', () => {
  const none = { nodes: new Set(), links: new Set() };
  const nothing = {
    structure: false,
    groups: false,
    levels: false,
    size: false,
    size3D: false,
    look: none,
  };
  const differ = (otherNodes: GraphNode[], otherLinks: GraphLink[]) =>
    compareGraphs(graph, graphOf({ nodes: otherNodes, links: otherLinks }));
  const [a, b, c] = nodes as [GraphNode, GraphNode, GraphNode];
  const [x, y] = links as [GraphLink, GraphLink];

  it('is none for equal data, in any order', () => {
    expect(differ(structuredClone(nodes), structuredClone(links))).toBeNull();
    expect(differ([c, b, a], [y, x])).toBeNull();
  });

  it('tells nodes and links that come, go or join others', () => {
    const structure = { ...nothing, structure: true };
    expect(differ([a, b], [x])).toEqual(structure);
    expect(differ([...nodes, { id: 'd' }], links)).toEqual(structure);
    expect(differ(nodes, [x, { ...y, target: 'a' }])).toMatchObject({
      structure: true,
    });
    expect(differ(nodes, [...links, ...linksOf('a>b')])).toMatchObject({
      structure: true,
    });
  });

  it('tells another image as another look', () => {
    const with1 = (src: string, opacity = 1) =>
      graphOf({ nodes: [{ ...a, image: { src, opacity } }, b, c], links });
    const look = { ...nothing, look: { ...none, nodes: new Set(['a']) } };
    const one = with1('https://a.example/1');
    expect(compareGraphs(graph, one)).toEqual(look);
    expect(compareGraphs(one, graph)).toEqual(look);
    expect(compareGraphs(one, with1('https://a.example/2'))).toEqual(look);
    expect(compareGraphs(one, with1('https://a.example/1', 0.5))).toEqual(look);
    expect(compareGraphs(one, with1('https://a.example/1'))).toBeNull();
  });

  it('tells group, level, size and look apart', () => {
    expect(differ([{ ...a, level: 0 }, b, c], links)).toEqual({
      ...nothing,
      levels: true,
    });
    expect(differ([{ ...a, group: 'g' }, b, c], links)).toEqual({
      ...nothing,
      groups: true,
    });
    expect(differ([{ ...a, size: 20 }, b, c], links)).toEqual({
      ...nothing,
      size: true,
      size3D: true,
      look: { ...none, nodes: new Set(['a']) },
    });
    expect(
      differ([a, { ...b, label: 'B' }, c], [x, { ...y, width: 3 }]),
    ).toEqual({
      ...nothing,
      look: { nodes: new Set(['b']), links: new Set([graph.links[1]!.id]) },
    });
    // What is not drawn is news as well.
    expect(differ([{ ...a, searchTerms: ['z'] }, b, c], links)).toEqual(
      nothing,
    );
    expect(differ(nodes, [{ ...x, weak: true }, y])).toEqual(nothing);
  });
});

describe("the application's objects", () => {
  it('have equal content by their members, at every depth', () => {
    const made = () => ({ a: [1, { b: NaN }], c: undefined, d: null });
    expect(sameContent(made(), made())).toBe(true);
    expect(sameContent(made(), { ...made(), d: 0 })).toBe(false);
    expect(sameContent({ a: undefined }, {})).toBe(false);
    expect(sameContent({ a: undefined }, { b: undefined })).toBe(false);
    expect(sameContent([1, 2], [1])).toBe(false);
    expect(sameContent([], {})).toBe(false);
    expect(sameContent(Object.assign(Object.create(null), { a: 1 }), { a: 1 }))
      // A plain object as well.
      .toBe(true);
  });

  it('that are functions, dates or instances equal only themselves', () => {
    const date = new Date(0);
    expect(sameContent({ date }, { date })).toBe(true);
    expect(sameContent({ date }, { date: new Date(0) })).toBe(false);
    expect(sameContent(new Map(), new Map())).toBe(false);
    const make = () => () => 1;
    expect(sameContent(make(), make())).toBe(false);
  });

  it('may be circular, or very deep', () => {
    const circle = (name: string) => {
      const item: Record<string, unknown> = { name };
      item.self = { item };
      return item;
    };
    expect(sameContent(circle('a'), circle('a'))).toBe(true);
    expect(sameContent(circle('a'), circle('b'))).toBe(false);
    const deep = () => {
      let item: unknown = 1;
      for (let i = 0; i < 50_000; i += 1) item = [item];
      return item;
    };
    expect(sameContent(deep(), deep())).toBe(true);
  });

  it('stay when they are equal, and the map with them', () => {
    const map = (...values: object[]) => new Map(values.entries());
    const before = map({ n: 1 }, { n: 2 });
    expect(keepEqual(before, map({ n: 1 }, { n: 2 }))).toBe(before);

    const other = { n: 3 };
    const after = keepEqual(before, map({ n: 1 }, other));
    expect(after).not.toBe(before);
    expect(after.get(0)).toBe(before.get(0));
    expect(after.get(1)).toBe(other);
    expect(keepEqual(before, map({ n: 1 })).size).toBe(1);
  });
});
