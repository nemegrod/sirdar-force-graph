import type { Graph, NodeId } from '../data/graph.js';
import { isShown } from './hidden-reasons.js';
import type { ShownBy } from './types.js';

/**
 * The shown neighbours of the node that link to no other shown node, and so go
 * with it when it is collapsed, hidden or removed. They are judged once, all on
 * the same state: what goes with a neighbour is not asked.
 */
export function companionsOf(
  graph: Graph,
  by: ShownBy,
  node: NodeId,
): readonly NodeId[] {
  return [...(graph.neighbours.get(node) ?? [])].filter(
    (id) => isShown(graph, by, id) && !linksElsewhere(graph, by, id, node),
  );
}

/**
 * The shown neighbours of removed nodes that link to no shown node at all. The
 * removed nodes are not shown, so their order does not matter.
 */
export function leftAlone(
  graph: Graph,
  by: ShownBy,
  removed: Iterable<NodeId>,
): readonly NodeId[] {
  const alone = new Set<NodeId>();
  for (const node of removed) {
    for (const id of companionsOf(graph, by, node)) alone.add(id);
  }
  return [...alone];
}

/**
 * True when a link joins the node to a shown node other than itself and
 * `chosen`. A weak link does not count for its source; for its target it does.
 */
function linksElsewhere(
  graph: Graph,
  by: ShownBy,
  id: NodeId,
  chosen: NodeId,
): boolean {
  return (graph.linksByNode.get(id) ?? []).some(({ source, target, weak }) => {
    if (weak && source === id) return false;
    const other = source === id ? target : source;
    return other !== id && other !== chosen && isShown(graph, by, other);
  });
}
