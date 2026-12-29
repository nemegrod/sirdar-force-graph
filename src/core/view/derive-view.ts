import type { Graph, NodeId } from '../data/graph.js';
import { companionsOf } from './companions.js';
import { hiddenInView, hiddenReasonsOf } from './hidden-reasons.js';
import type { DerivedView, NodeOffers, ShownBy } from './types.js';

/**
 * Derives what is shown. The application's filter and removal decide what may be
 * shown; focus, collapse and hide choose within that, and nothing else hides
 * anything.
 */
export function deriveView(graph: Graph, by: ShownBy): DerivedView {
  const { focus, removed, filter } = by;

  const shownNodes = new Set<NodeId>();
  for (const node of graph.nodes.values()) {
    if (hiddenReasonsOf(node, by).length === 0) shownNodes.add(node.id);
  }

  const hidden = hiddenInView(by);
  let hiddenCount = 0;
  for (const id of hidden) if (!removed.has(id)) hiddenCount += 1;

  let filteredMembers = 0;
  for (const id of focus?.members ?? []) {
    if (id === focus?.root || shownNodes.has(id)) continue;
    if (!removed.has(id) && !hidden.has(id)) filteredMembers += 1;
  }

  return {
    shownNodes,
    shownLinks: graph.links.filter(
      ({ id, source, target }) =>
        shownNodes.has(source) &&
        shownNodes.has(target) &&
        !filter.links.has(id),
    ),
    hiddenReasons: (id) => {
      const node = graph.nodes.get(id);
      return node === undefined ? [] : hiddenReasonsOf(node, by);
    },
    offers: (node) => ({
      expand: expandOffer(graph, shownNodes, node),
      collapse: companionsOf(graph, by, node).length > 0,
    }),
    hiddenCount,
    removedCount: removed.size,
    filteredMembers,
    rootAway: rootAwayOf(by, shownNodes),
    rootIsolated:
      focus !== null && graph.neighbours.get(focus.root)?.size === 0,
    message: messageOf(graph, shownNodes.size),
  };
}

function expandOffer(
  graph: Graph,
  shownNodes: ReadonlySet<NodeId>,
  node: NodeId,
): NodeOffers['expand'] {
  const neighbours = [...(graph.neighbours.get(node) ?? [])];
  if (neighbours.length === 0) return 'noNeighbour';
  return neighbours.every((id) => shownNodes.has(id)) ? 'allShown' : 'some';
}

function rootAwayOf(
  { focus, removed }: ShownBy,
  shownNodes: ReadonlySet<NodeId>,
): DerivedView['rootAway'] {
  if (focus === null || shownNodes.has(focus.root)) return null;
  if (removed.has(focus.root)) return 'removed';
  return focus.hidden.has(focus.root) ? 'hidden' : 'filtered';
}

function messageOf(graph: Graph, shownCount: number): DerivedView['message'] {
  if (graph.nodes.size === 0) return 'noNodes';
  return shownCount === 0 ? 'nothingShown' : null;
}
