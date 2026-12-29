import type { RefObject } from 'react';
import { cutLabel } from '../../core/cut-label.js';
import type { GraphTexts, NodeAction } from '../../core/texts.js';
import type { ForceGraphHandle, NodeState } from '../../core/types.js';
import { Menu } from '../ui/Menu.js';
import { nodeRows } from './node-actions.js';

interface NodeMenuProps {
  graph: ForceGraphHandle;
  node: NodeState;
  actions: readonly NodeAction[];
  /** Window coordinates. */
  at: { readonly x: number; readonly y: number };
  texts: GraphTexts;
  maxLength: number;
  /** The element of the graph, which handles its own presses. */
  stageArea: RefObject<Element | null>;
}

/** What can be done with one node. */
export function NodeMenu({
  graph,
  node,
  actions,
  at,
  texts,
  maxLength,
  stageArea,
}: NodeMenuProps) {
  const { id } = node.node;
  const label = node.node.label ?? id;
  return (
    <Menu
      name={texts.menuName(label)}
      heading={cutLabel(label, maxLength)}
      width={240}
      items={nodeRows(actions, node, texts).map((row) => ({
        ...row,
        onChoose: () => graph[row.id](id),
      }))}
      anchor={{ kind: 'point', at }}
      notOutside={[stageArea]}
      onClose={() => graph.close('menu')}
    />
  );
}
