import type { Graph, ModelNode, NodeId } from '../data/graph.js';
import type { HiddenReason } from '../types.js';
import type { ShownBy } from './types.js';

/** Every reason that hides the node, in a fixed order; none when it is shown. */
export function hiddenReasonsOf(
  node: ModelNode,
  by: ShownBy,
): HiddenReason['kind'][] {
  const { focus, removed, filter } = by;
  const reasons: HiddenReason['kind'][] = [];
  if (removed.has(node.id)) reasons.push('removed');
  if (focus !== null && !focus.members.has(node.id)) reasons.push('notInFocus');
  if (filter.nodes.has(node.id)) reasons.push('filtered');
  if (hiddenInView(by).has(node.id)) reasons.push('hidden');
  return reasons;
}

/** The hidden nodes that count now: during a focus only those hidden in it. */
export function hiddenInView({
  focus,
  hidden,
}: Pick<ShownBy, 'focus' | 'hidden'>): ReadonlySet<NodeId> {
  return focus === null ? hidden : focus.hidden;
}

export function isShown(graph: Graph, by: ShownBy, id: NodeId): boolean {
  const node = graph.nodes.get(id);
  return node !== undefined && hiddenReasonsOf(node, by).length === 0;
}
