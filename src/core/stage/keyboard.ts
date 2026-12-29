import type { NodeId } from '../data/graph.js';
import type { NodeAction } from '../texts.js';
import type { Point, ViewAction } from '../view/types.js';

export type Direction = 'up' | 'down' | 'left' | 'right';

export type KeyCommand =
  | { readonly kind: 'move' | 'pan'; readonly direction: Direction }
  | {
      readonly kind:
        | 'select'
        | 'menu'
        | 'focus'
        | 'expand'
        | 'collapse'
        | 'hide'
        | 'remove'
        | 'pickUp'
        | 'unpin'
        | 'zoomIn'
        | 'zoomOut'
        | 'fit'
        | 'escape';
    };

export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const COMMANDS: Readonly<Record<string, KeyCommand>> = {
  Enter: { kind: 'select' },
  ContextMenu: { kind: 'menu' },
  f: { kind: 'focus' },
  F: { kind: 'focus' },
  e: { kind: 'expand' },
  E: { kind: 'expand' },
  c: { kind: 'collapse' },
  C: { kind: 'collapse' },
  h: { kind: 'hide' },
  H: { kind: 'hide' },
  Delete: { kind: 'remove' },
  Backspace: { kind: 'remove' },
  m: { kind: 'pickUp' },
  M: { kind: 'pickUp' },
  r: { kind: 'unpin' },
  R: { kind: 'unpin' },
  '+': { kind: 'zoomIn' },
  '-': { kind: 'zoomOut' },
  '0': { kind: 'fit' },
  Escape: { kind: 'escape' },
};

/** How far one press of an arrow key moves a picked-up node, on screen. */
export const MOVE_STEP = 10;

/**
 * What a key press asks of the graph, or null when it is not the graph's. Keys
 * held with Ctrl, Meta or Alt are the browser's. In 3D `move` turns the graph
 * and `select` is a command only while a node is picked up.
 */
export function keyCommand(press: KeyPress): KeyCommand | null {
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  const direction = ARROWS[press.key];
  if (direction !== undefined) {
    return { kind: press.shiftKey ? 'pan' : 'move', direction };
  }
  if (press.key === 'F10') return press.shiftKey ? { kind: 'menu' } : null;
  return COMMANDS[press.key] ?? null;
}

/** The action of a command on a node; null for every other command. */
export function nodeCommandAction(
  { kind }: KeyCommand,
  node: NodeId,
): ViewAction | null {
  switch (kind) {
    case 'focus':
      return { type: 'focusNode', node };
    case 'expand':
      return { type: 'expandNode', node };
    case 'collapse':
      return { type: 'collapseNode', node };
    case 'hide':
      return { type: 'hideNode', node };
    case 'remove':
      return { type: 'removeNode', node };
    default:
      return null;
  }
}

/** What the application can take from the user, on every route. */
export function nodeActionOf({ kind }: KeyCommand): NodeAction | null {
  switch (kind) {
    case 'focus':
    case 'expand':
    case 'collapse':
    case 'hide':
    case 'remove':
      return kind;
    default:
      return null;
  }
}

/** A key that is held does not repeat these: each takes nodes away. */
export function actsOnce({ kind }: KeyCommand): boolean {
  return kind === 'collapse' || kind === 'hide' || kind === 'remove';
}

export interface PlacedNode extends Point {
  readonly id: NodeId;
}

/** One step of a unit in each direction, in screen coordinates. */
export const STEPS: Readonly<Record<Direction, Point>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * The node to move to from a point: among those that lie more in the direction
 * than across it, the closest, and of equals the first given.
 */
export function nearestNode(
  from: Point,
  nodes: Iterable<PlacedNode>,
  direction: Direction,
): NodeId | null {
  const step = STEPS[direction];
  let best: NodeId | null = null;
  let bestScore = Infinity;
  for (const { id, x, y } of nodes) {
    const along = (x - from.x) * step.x + (y - from.y) * step.y;
    const across = Math.abs((x - from.x) * step.y - (y - from.y) * step.x);
    if (along <= 0 || along < across) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The node where keyboard focus enters the graph: the one that had it last, else
 * the selected one, else the one nearest the middle. Null when none is shown.
 */
export function entryNode(
  nodes: readonly PlacedNode[],
  lastFocused: NodeId | null,
  selected: NodeId | null,
  middle: Point,
): NodeId | null {
  for (const wanted of [lastFocused, selected]) {
    if (nodes.some(({ id }) => id === wanted)) return wanted;
  }
  let best: NodeId | null = null;
  let bestDistance = Infinity;
  for (const { id, x, y } of nodes) {
    const distance = Math.hypot(x - middle.x, y - middle.y);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}
