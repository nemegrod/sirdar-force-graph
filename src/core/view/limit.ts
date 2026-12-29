/*
 * The rules of the node limit: which nodes it leaves out, and what an expansion
 * past it would take.
 */
import type { Filter, Graph, NodeId } from '../data/graph.js';
import { shownNodesOf } from './hidden-reasons.js';
import type { ShownBy, ViewState } from './types.js';

/** Without a limit nobody is left out, and nobody is called for. */
export const NONE_OVER: ReadonlySet<NodeId> = new Set();
export const NONE_CALLED: readonly NodeId[] = [];

/** What an expansion of a node would do. */
export interface ExpansionPlan {
  /** The neighbours it would show and that are not shown now. */
  readonly comes: readonly NodeId[];
  /** How many of them find room once the others have made way. */
  readonly fits: number;
  /** Who makes way. */
  readonly hides: readonly NodeId[];
  /** More nodes would be shown than the limit allows. */
  readonly asks: boolean;
}

/**
 * Every node, the first to be shown first: the focused one, those that the user
 * has called for, and the others as given.
 */
function inOrder(graph: Graph, { focus, called }: ViewState): NodeId[] {
  return [
    ...new Set([
      ...(focus === null ? [] : [focus.root]),
      ...called,
      ...graph.nodes.keys(),
    ]),
  ];
}

/** Which nodes the limit leaves out, decided anew: `state.over` is not read. */
export function decideOver(
  graph: Graph,
  state: ViewState,
  filter: Filter,
): ReadonlySet<NodeId> {
  const { limit } = state;
  if (limit === null) return NONE_OVER;
  const allowed = shownNodesOf(graph, shownBy(state, filter, NONE_OVER));
  if (allowed.size <= limit) return NONE_OVER;
  return new Set(
    inOrder(graph, state)
      .filter((id) => allowed.has(id))
      .slice(limit),
  );
}

/**
 * Lets a node in that nothing but the limit keeps away. When there is no room,
 * the last of the order gives way to it. Null when nobody can.
 */
export function exchange(
  graph: Graph,
  state: ViewState,
  filter: Filter,
  node: NodeId,
): ReadonlySet<NodeId> | null {
  const over = new Set(state.over);
  over.delete(node);
  const shown = shownNodesOf(graph, shownBy(state, filter, over));
  if (state.limit === null || shown.size <= state.limit) return over;
  const last = inOrder(graph, state)
    .filter((id) => shown.has(id) && id !== node && id !== state.focus?.root)
    .at(-1);
  return last === undefined ? null : over.add(last);
}

/**
 * What an expansion of a shown node would do; null when it brings in nothing or
 * there is no limit.
 */
export function planExpansion(
  graph: Graph,
  state: ViewState,
  filter: Filter,
  node: NodeId,
): ExpansionPlan | null {
  const { limit, removed, selected, focus } = state;
  if (limit === null) return null;
  const shown = shownNodesOf(graph, shownBy(state, filter, state.over));
  const neighbours = graph.neighbours.get(node) ?? NONE_OVER;
  // An expansion lifts every other reason. The focused node comes first, since
  // the limit never leaves it out.
  const comes = [
    ...new Set([
      ...(focus === null ? [] : [focus.root]),
      ...graph.nodes.keys(),
    ]),
  ].filter(
    (id) =>
      neighbours.has(id) &&
      !shown.has(id) &&
      !removed.has(id) &&
      !filter.nodes.has(id),
  );
  if (comes.length === 0) return null;

  const room = Math.max(0, limit - shown.size);
  const lacking = comes.length - room;
  if (lacking <= 0) {
    return { comes, fits: comes.length, hides: [], asks: false };
  }
  const links = new Map<NodeId, number>();
  for (const { id, source, target } of graph.links) {
    if (!shown.has(source) || !shown.has(target) || filter.links.has(id)) {
      continue;
    }
    for (const end of new Set([source, target])) {
      links.set(end, (links.get(end) ?? 0) + 1);
    }
  }
  const spared = new Set([...selected, focus?.root, node, ...neighbours]);
  const hides = inOrder(graph, state)
    .filter((id) => links.get(id) === 1 && !spared.has(id))
    .slice(-lacking);
  return { comes, fits: room + hides.length, hides, asks: true };
}

function shownBy(
  { focus, hidden, removed }: ViewState,
  filter: Filter,
  over: ReadonlySet<NodeId>,
): ShownBy {
  return { focus, hidden, removed, over, filter };
}
