import type { GraphNode, GraphOptions } from '../types.js';
import type { Intake } from './build-graph.js';
import type { Filter, LinkId, NodeId } from './graph.js';

export const NO_FILTER: Filter = { nodes: new Map(), links: new Set() };

/**
 * Asks the application's functions once for every node and link. They get the
 * application's own objects.
 */
export function readFilter(
  given: Intake['given'],
  {
    isVisible,
    isLinkVisible,
    whyHidden,
  }: Pick<GraphOptions, 'isVisible' | 'isLinkVisible' | 'whyHidden'>,
): Filter {
  const nodes = new Map<NodeId, readonly string[]>();
  const links = new Set<LinkId>();
  if (isVisible !== undefined) {
    for (const [id, node] of given.nodes) {
      if (!isVisible(node)) nodes.set(id, wordsOf(whyHidden, node));
    }
  }
  if (isLinkVisible !== undefined) {
    for (const [id, link] of given.links) {
      if (!isLinkVisible(link)) links.add(id);
    }
  }
  return { nodes, links };
}

/** True when the two keep the same away, for the same reasons. */
export function sameFilter(a: Filter, b: Filter): boolean {
  return (
    a.nodes.size === b.nodes.size &&
    a.links.size === b.links.size &&
    [...a.links].every((id) => b.links.has(id)) &&
    [...a.nodes].every(([id, words]) => {
      const others = b.nodes.get(id);
      return (
        others?.length === words.length &&
        words.every((word, index) => word === others[index])
      );
    })
  );
}

function wordsOf(
  whyHidden: GraphOptions['whyHidden'],
  node: GraphNode,
): readonly string[] {
  const words: unknown = whyHidden?.(node);
  return Array.isArray(words)
    ? words.filter((word) => typeof word === 'string' && word !== '')
    : [];
}
