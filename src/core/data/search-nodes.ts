import { compareCodePoints } from './compare-code-points.js';
import type { Graph, ModelNode, NodeId } from './graph.js';

const collator = new Intl.Collator('en', { numeric: true });
/** The nodes in the order of their labels, made on the first search. */
const indexes = new WeakMap<Graph, readonly ModelNode[]>();

/**
 * Finds the nodes with a term that contains the text, ignoring case. The terms
 * of a node are its label and its `searchTerms`. Nodes with a term that begins
 * with the text come first; each group is ordered by the label.
 */
export function searchNodes(
  graph: Graph,
  text: string,
  limit: number,
): { matches: readonly NodeId[]; total: number } {
  const wanted = text.trim().toLowerCase();
  if (wanted === '') return { matches: [], total: 0 };

  const starting: NodeId[] = [];
  const others: NodeId[] = [];
  for (const { id, terms } of searchIndex(graph)) {
    if (terms.some((each) => each.startsWith(wanted))) starting.push(id);
    else if (terms.some((each) => each.includes(wanted))) others.push(id);
  }
  const all = [...starting, ...others];
  return { matches: all.slice(0, limit), total: all.length };
}

function searchIndex(graph: Graph): readonly ModelNode[] {
  let index = indexes.get(graph);
  if (index === undefined) {
    index = [...graph.nodes.values()].sort(
      (a, b) =>
        collator.compare(a.label, b.label) || compareCodePoints(a.id, b.id),
    );
    indexes.set(graph, index);
  }
  return index;
}
