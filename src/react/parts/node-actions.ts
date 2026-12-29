import type { NodeState } from '../../core/types.js';
import type { GraphTexts, NodeAction } from '../../core/texts.js';

export interface NodeRow {
  readonly id: NodeAction;
  readonly label: string;
  /** The key that does the same on the graph. */
  readonly keyHint: string;
  /** What the row does, in one line, or why it would change nothing. */
  readonly description: string;
  readonly unavailable: boolean;
  readonly dividerBefore: boolean;
}

/** The actions in their order, in the groups that dividers part. */
const GROUPS: readonly (readonly NodeAction[])[] = [
  ['focus'],
  ['expand', 'collapse'],
  ['hide', 'remove'],
];

/** The line that says why a row would change nothing; null: it has none. */
function reason(
  action: NodeAction,
  { unavailable }: NodeState,
  texts: GraphTexts,
): string | null {
  if (action === 'expand') {
    if (unavailable.expand === 'noNeighbours') return texts.noNeighbours;
    if (unavailable.expand === 'allShown') return texts.allNeighboursShown;
  }
  if (action === 'collapse' && unavailable.collapse === 'nothingToCollapse') {
    return texts.noNeighbourToCollapse;
  }
  return null;
}

/** The rows of the node menu for the actions that the user has. */
export function nodeRows(
  actions: readonly NodeAction[],
  node: NodeState,
  texts: GraphTexts,
): NodeRow[] {
  const rows: NodeRow[] = [];
  const keys: Record<NodeAction, string> = {
    focus: 'F',
    expand: 'E',
    collapse: 'C',
    hide: 'H',
    remove: texts.removeKey,
  };
  for (const group of GROUPS) {
    const own = group.filter((action) => actions.includes(action));
    const parted = rows.length > 0;
    own.forEach((action, index) => {
      const why = reason(action, node, texts);
      const shut =
        (action === 'focus' || action === 'expand' || action === 'collapse') &&
        node.unavailable[action] !== null;
      rows.push({
        id: action,
        label: texts[action],
        keyHint: keys[action],
        description: why ?? texts[`${action}Line`],
        unavailable: shut,
        dividerBefore: parted && index === 0,
      });
    });
  }
  return rows;
}
