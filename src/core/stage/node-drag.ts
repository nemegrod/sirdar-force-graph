import { drag, dragEnable } from 'd3-drag';
import type { D3DragEvent, DragBehavior } from 'd3-drag';
import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import type { Graph, NodeId } from '../data/graph.js';
import type { GraphTexts } from '../texts.js';
import type { Point } from '../view/types.js';
import { MOVE_STEP, STEPS } from './keyboard.js';
import type { Direction, KeyCommand } from './keyboard.js';
import { animates } from './layout-engine.js';
import type { LayoutEngine, SimNode } from './layout-engine.js';

/** A press that moves less than this is a click, not a pan or a drag. */
export const CLICK_DISTANCE = 3.99;

/** What moving a node needs of the stage around it. */
export interface NodeDragHost {
  /** A node is taken: end following, hide the tooltip. */
  begun(this: void): void;
  /** What a drag of the node moves, the node itself first. */
  group(this: void, node: NodeId): readonly NodeId[];
  /** Places the elements. */
  moved(this: void): void;
  /** Pans until the point of a keyboard move is well inside the stage. */
  reveal(this: void, at: Point): void;
  /** The `k` of the camera. */
  scale(this: void): number;
  pin(this: void, node: NodeId): void;
  announce(this: void, text: string): void;
  texts(this: void): GraphTexts;
  /** For what runs from an event, whose exception nobody else would see. */
  guard(this: void, run: () => void): void;
}

type NodeDragEvent = D3DragEvent<SVGGElement, SimNode, SimNode>;

/** A press on a node with the primary button, up to its release. */
interface Gesture {
  readonly id: NodeId;
  /** The nodes that move: the pressed one alone until the drag begins. */
  group: readonly NodeId[];
  readonly clientX: number;
  readonly clientY: number;
  /** The window that `d3-drag` listens on. */
  readonly view: Window;
  /** The press reported its button, so a later move can miss it. */
  readonly reportsButton: boolean;
  /** `ignored`: cancelled, or its node is gone; nothing more comes of it. */
  phase: 'pressed' | 'dragging' | 'ignored';
}

/** A node picked up with the keyboard. */
interface Carry {
  readonly id: NodeId;
  at: Point;
  moved: boolean;
}

/** Moving a node, with the pointer or with the keyboard. */
export class NodeDrag {
  private readonly svg: SVGSVGElement;
  private graph: Graph;
  private readonly engine: LayoutEngine;
  private readonly host: NodeDragHost;
  private readonly behaviour: DragBehavior<SVGGElement, SimNode, unknown>;
  private gesture: Gesture | null = null;
  private carry: Carry | null = null;
  /** True from a drag until the next primary press. */
  private dragged = false;
  private previousDragged = false;
  /** True when the click that the primary release may cause must not count. */
  private ignoreClick = false;

  constructor(
    svg: SVGSVGElement,
    graph: Graph,
    engine: LayoutEngine,
    host: NodeDragHost,
  ) {
    this.svg = svg;
    this.graph = graph;
    this.engine = engine;
    this.host = host;
    // Attached to the node elements, where it keeps the press from the zoom.
    this.behaviour = drag<SVGGElement, SimNode>()
      .clickDistance(CLICK_DISTANCE)
      .touchable(false)
      .on('start', (event: NodeDragEvent, node) =>
        host.guard(() => this.dragStart(event, node.id)),
      )
      .on('drag', (event: NodeDragEvent) =>
        host.guard(() => this.dragMove(event)),
      )
      .on('end', (event: NodeDragEvent) =>
        host.guard(() => this.dragEnd(event)),
      );
  }

  /** Takes over new data; a node that is gone is let go of before. */
  setGraph(graph: Graph): void {
    this.cancelIfHidden(new Set(graph.nodes.keys()));
    this.graph = graph;
  }

  /** Lets the node elements be dragged; called after each join of them. */
  attach(nodes: Selection<SVGGElement, SimNode, SVGGElement, unknown>): void {
    nodes.call(this.behaviour);
  }

  /** A pointer drag runs. */
  get dragging(): boolean {
    return this.gesture?.phase === 'dragging';
  }

  /** A node is picked up with the keyboard. */
  get carrying(): boolean {
    return this.carry !== null;
  }

  /** The node is being moved, by either. */
  moves(id: NodeId): boolean {
    return (
      this.carry?.id === id ||
      (this.dragging && this.gesture?.group.includes(id) === true)
    );
  }

  /** The primary press before this one was a drag. */
  get afterDrag(): boolean {
    return this.previousDragged;
  }

  /** Every press on the graph, before `d3-drag` sees it. */
  press(button: number): void {
    if (button === 0) {
      // A new primary press while one is still held: its release was lost.
      this.abandon();
      // Only primary presses tell a click from a double-click.
      this.previousDragged = this.dragged;
      this.dragged = false;
      this.ignoreClick = false;
    } else if (this.gesture !== null) {
      // Another button ends the gesture, whether it has dragged or not, and no
      // click comes of it; the press then does what it always does.
      this.abandon();
      this.ignoreClick = true;
    }
    this.drop();
  }

  /** True once for the click of a press whose gesture was ended or cancelled. */
  takesClick(): boolean {
    const taken = this.ignoreClick;
    this.ignoreClick = false;
    return taken;
  }

  pickUp(id: NodeId): void {
    if (this.gesture !== null) return;
    const { x, y } = this.engine.node(id);
    this.carry = { id, at: { x, y }, moved: false };
    this.host.begun();
    this.engine.beginDrag([id], animates());
    this.host.announce(this.host.texts().pickedUp(this.labelOf(id)));
  }

  /** While a node is picked up, the other keys of the graph do nothing. */
  key(command: KeyCommand): void {
    if (this.carry === null) return;
    if (command.kind === 'move') {
      this.step(this.carry, command.direction);
    } else if (command.kind === 'select') {
      this.drop();
    } else if (command.kind === 'escape') {
      this.cancelCarry();
    }
  }

  /** Drops a picked-up node; one that never moved stays as it was. */
  drop(): void {
    const { carry } = this;
    if (carry === null) return;
    if (!carry.moved) {
      this.cancelCarry();
      return;
    }
    this.carry = null;
    this.engine.endDrag();
    this.host.announce(this.host.texts().dropped(this.labelOf(carry.id)));
    this.host.pin(carry.id);
  }

  /**
   * A node that an action hides can be neither dragged nor carried. The nodes
   * that are dragged with it go back as well.
   */
  cancelIfHidden(shown: ReadonlySet<NodeId>): void {
    if (this.gesture?.group.some((id) => !shown.has(id)) === true) {
      this.cancelGesture(this.gesture);
    }
    if (this.carry !== null && !shown.has(this.carry.id)) {
      this.cancelCarry();
    }
  }

  /** Puts back what a pointer drags and ends the gesture, as Escape does. */
  cancel(): void {
    if (this.gesture !== null) this.cancelGesture(this.gesture);
  }

  /** Removes the listeners; sends no action. */
  destroy(): void {
    this.stopListeningToDrag();
    this.releaseGesture();
    this.carry = null;
  }

  private dragStart(event: NodeDragEvent, id: NodeId): void {
    const { clientX, clientY, buttons, view } = event.sourceEvent as MouseEvent;
    if (view === null) return;
    this.gesture = {
      id,
      group: [id],
      clientX,
      clientY,
      view,
      reportsButton: (buttons & 1) !== 0,
      phase: 'pressed',
    };
    window.addEventListener('blur', this.onBlur);
  }

  private dragMove(event: NodeDragEvent): void {
    const { gesture } = this;
    if (gesture === null || gesture.phase === 'ignored') return;
    const { clientX, clientY, buttons } = event.sourceEvent as MouseEvent;
    // The button is up and no release came, as after a browser's own dialog.
    if (gesture.reportsButton && (buttons & 1) === 0) {
      this.abandon();
      return;
    }
    if (gesture.phase === 'pressed') {
      const moved = Math.hypot(
        clientX - gesture.clientX,
        clientY - gesture.clientY,
      );
      // The same limit by which `d3-drag` takes the click away.
      if (moved <= CLICK_DISTANCE) return;
      this.beginDrag(gesture);
    }
    this.moveDragged(event);
  }

  private dragEnd(event: NodeDragEvent): void {
    if (this.gesture?.phase === 'dragging') {
      this.moveDragged(event);
      this.finishDrag(this.gesture.group);
    }
    // `d3-drag` ends at the release of any button. Another one than the primary,
    // whose press the graph did not see, as over a panel: the primary one is
    // still held and would click.
    if ((event.sourceEvent as MouseEvent).button !== 0) this.ignoreClick = true;
    this.releaseGesture();
  }

  private beginDrag(gesture: Gesture): void {
    gesture.phase = 'dragging';
    gesture.group = this.host.group(gesture.id);
    this.dragged = true;
    this.host.begun();
    this.engine.beginDrag(gesture.group, animates());
    this.svg.classList.add('is-dragging');
    window.addEventListener('keydown', this.onDragKey, true);
  }

  /** `d3-drag` gives graph coordinates, whatever the zoom. */
  private moveDragged({ x, y }: NodeDragEvent): void {
    this.engine.dragTo({ x, y });
    this.host.moved();
  }

  private finishDrag(group: readonly NodeId[]): void {
    this.engine.endDrag();
    this.endDragging();
    for (const node of group) this.host.pin(node);
  }

  /** The nodes return; the rest of the gesture is ignored. */
  private cancelGesture(gesture: Gesture): void {
    if (gesture.phase === 'dragging') {
      this.engine.cancelDrag();
      this.endDragging();
      this.host.moved();
    }
    gesture.phase = 'ignored';
    this.ignoreClick = true;
  }

  private endDragging(): void {
    this.svg.classList.remove('is-dragging');
    window.removeEventListener('keydown', this.onDragKey, true);
  }

  private releaseGesture(): void {
    window.removeEventListener('blur', this.onBlur);
    this.endDragging();
    this.gesture = null;
  }

  /**
   * Ends a gesture whose release will not be seen, such as when the window is
   * left: what is dragged is dropped where it is.
   */
  private abandon(): void {
    const { gesture } = this;
    if (gesture === null) return;
    this.stopListeningToDrag();
    if (gesture.phase !== 'pressed') this.ignoreClick = true;
    if (gesture.phase === 'dragging') this.finishDrag(gesture.group);
    this.releaseGesture();
  }

  /** Takes down what `d3-drag` set up on the window for the running press. */
  private stopListeningToDrag(): void {
    if (this.gesture === null) return;
    const { view } = this.gesture;
    select(view).on('mousemove.drag mouseup.drag', null);
    dragEnable(view);
  }

  private readonly onBlur = (): void => this.host.guard(() => this.abandon());

  /** Escape during a drag only cancels it; the key goes no further. */
  private readonly onDragKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || this.gesture === null) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { gesture } = this;
    this.host.guard(() => this.cancelGesture(gesture));
  };

  private step(carry: Carry, direction: Direction): void {
    const step = STEPS[direction];
    const size = MOVE_STEP / this.host.scale();
    carry.at = {
      x: carry.at.x + step.x * size,
      y: carry.at.y + step.y * size,
    };
    carry.moved = true;
    this.engine.dragTo(carry.at);
    this.host.moved();
    this.host.reveal(carry.at);
  }

  private cancelCarry(): void {
    this.carry = null;
    this.engine.cancelDrag();
    this.host.moved();
    this.host.announce(this.host.texts().moveCancelled);
  }

  private labelOf(id: NodeId): string {
    return this.graph.nodes.get(id)?.label ?? '';
  }
}
