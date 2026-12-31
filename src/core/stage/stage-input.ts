/*
 * What a stage is given, and the pure comparisons of two inputs that the 2D and
 * the 3D stage both use.
 */
import type { GraphDiff } from '../data/compare-graphs.js';
import type { Graph, NodeId } from '../data/graph.js';
import type { NodeAction } from '../texts.js';
import type { ResolvedSettings } from '../types.js';
import type { DerivedView, ViewState } from '../view/types.js';

export interface StageInput {
  readonly graph: Graph;
  /** Against the graph of the input before; null when it is the same. */
  readonly diff: GraphDiff | null;
  readonly state: ViewState;
  readonly view: DerivedView;
  readonly settings: ResolvedSettings;
  /** That chosen or given, in px; null: as the style sheet has it. */
  readonly textSize: number | null;
  /** What the user can do with a node. */
  readonly actions: readonly NodeAction[];
  /** The application answers when the menu of a node is asked for. */
  readonly hasMenu: boolean;
  /** A menu is open over the graph. */
  readonly menuOpen: boolean;
}

/**
 * Sets the size of the text on the element of a stage, whose labels and names
 * inherit it, or leaves it to the style sheet.
 */
export function sizeText(
  { style }: HTMLElement | SVGElement,
  { textSize }: StageInput,
): void {
  const size = textSize === null ? '' : `${textSize}px`;
  if (style.fontSize !== size) style.fontSize = size;
}

/** True when the two show the same nodes and links, by their ids. */
export function showsSame(a: DerivedView, b: DerivedView): boolean {
  return (
    a.shownNodes.size === b.shownNodes.size &&
    a.shownLinks.length === b.shownLinks.length &&
    [...a.shownNodes].every((id) => b.shownNodes.has(id)) &&
    a.shownLinks.every(({ id }, index) => id === b.shownLinks[index]?.id)
  );
}

/**
 * The nodes that a drag of this one moves, itself first: the other selected
 * ones that are shown as well, when it is selected with them.
 */
export function groupOf(
  { selected }: ViewState,
  { shownNodes }: DerivedView,
  node: NodeId,
): readonly NodeId[] {
  if (!selected.includes(node)) return [node];
  return [node, ...selected.filter((id) => id !== node && shownNodes.has(id))];
}

/** True when a node was hidden or removed, or brought back. */
export function acted(a: ViewState, b: ViewState): boolean {
  const differ = (one?: ReadonlySet<NodeId>, other?: ReadonlySet<NodeId>) =>
    one?.size !== other?.size || [...(one ?? [])].some((id) => !other?.has(id));
  return (
    differ(a.hidden, b.hidden) ||
    differ(a.removed, b.removed) ||
    differ(a.focus?.hidden, b.focus?.hidden)
  );
}

/** A focus has ended by "Show full graph", with no node to centre. */
export function endsFocusByRestore(
  before: ViewState,
  after: ViewState,
): boolean {
  const { camera } = after;
  return (
    before.focus !== null &&
    after.focus === null &&
    camera.kind === 'restore' &&
    camera.thenCentre === null
  );
}

/** A node is hidden or removed and can be brought back. */
function canReset({ hiddenCount, removedCount }: DerivedView): boolean {
  return hiddenCount > 0 || removedCount > 0;
}

/** Nothing is left to reset, or the message of an empty view has ended. */
export function endsReset(previous: StageInput, input: StageInput): boolean {
  const nothingToReset = canReset(previous.view) && !canReset(input.view);
  const shownAgain =
    previous.view.message === 'nothingShown' && input.view.message === null;
  return (
    (nothingToReset || shownAgain) &&
    input.state.camera.seq === previous.state.camera.seq
  );
}

/** The node that a new camera request centres and brings on screen. */
export function revealedNode(
  previous: StageInput,
  input: StageInput,
): NodeId | null {
  const { camera } = input.state;
  if (camera.seq === previous.state.camera.seq) return null;
  const node =
    camera.kind === 'centre'
      ? camera.node
      : camera.kind === 'restore'
        ? camera.thenCentre
        : null;
  return node !== null &&
    !previous.view.shownNodes.has(node) &&
    input.view.shownNodes.has(node)
    ? node
    : null;
}

/**
 * True when the control that was pressed has gone with its own press, so that
 * the browser has left focus on the page.
 */
export function leavesFocusOnBody(
  previous: StageInput,
  input: StageInput,
): boolean {
  return (
    endsFocusByRestore(previous.state, input.state) ||
    endsReset(previous, input) ||
    revealedNode(previous, input) !== null
  );
}
