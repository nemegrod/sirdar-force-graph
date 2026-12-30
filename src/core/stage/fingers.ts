import type { NodeId } from '../data/graph.js';
import type { Point } from '../view/types.js';

/** A finger that moves less than this, in px, has not moved. */
const MOVE = 10;
/** How far from the edge of a node, in px, a finger still means it. */
export const NEAR = 12;
const LONG_PRESS = 500;
/** The longest time between two taps that count as a double tap. */
const DOUBLE_TAP = 350;

const TEXT_FIELDS = 'input, textarea, select, [contenteditable]';

export interface Finger {
  /** That of its pointer events. */
  readonly id: number;
  /** In px of the window. */
  readonly at: Point;
}

/** What a stage does for fingers; each on the way that its mouse takes. */
export interface FingerHost {
  /** For what runs from an event, whose exception nobody else would see. */
  guard(this: void, run: () => void): void;
  /** The node exactly under the finger, as for the mouse. */
  nodeOn(this: void, event: PointerEvent): NodeId | null;
  /** The nearest node whose edge is within `NEAR`, or that the point is in. */
  nodeNear(this: void, at: Point): NodeId | null;
  /** `shift`: with two fingers. */
  tap(
    this: void,
    finger: Finger,
    node: NodeId | null,
    shift: boolean,
    count: 1 | 2,
  ): void;
  /** The menu of a node is asked for. */
  menu(this: void, finger: Finger, node: NodeId): void;
  /** A drag begins, where the finger landed. */
  take(this: void, finger: Finger, node: NodeId | null): void;
  drag(this: void, finger: Finger): void;
  drop(this: void, finger: Finger): void;
  /** Ends a drag; moved nodes go back. */
  undo(this: void, finger: Finger): void;
  /** Moves what was at one point to another and scales by a factor there. */
  pinch(this: void, from: Point, to: Point, factor: number): void;
}

/** A finger on the stage. The node is kept by its id: elements may change. */
interface Held extends Finger {
  at: Point;
  readonly landed: Point;
  /** The node it landed on. */
  readonly node: NodeId | null;
}

/**
 * Tells what the fingers on a drawing do. One is the mouse with its button
 * down, two are the mouse with Shift, or move and scale the view.
 */
export class Fingers {
  private readonly element: HTMLElement | SVGSVGElement;
  private readonly host: FingerHost;
  private readonly takesPen: boolean;
  private readonly listening = new AbortController();
  /** `spent`: nothing more comes of it until the last finger is lifted. */
  private phase: 'idle' | 'resting' | 'dragging' | 'pinching' | 'spent' =
    'idle';
  /** In the order they landed. Only the first two count. */
  private readonly held = new Map<number, Held>();
  /** A pen that has landed; the browser may treat it as a finger. */
  private pen: Held | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** A finger has rested for long where there is no node. */
  private rested = false;
  /** The tap that another one would make a double tap. */
  private lastTap: {
    readonly time: number;
    readonly node: NodeId | null;
  } | null = null;

  constructor(
    element: HTMLElement | SVGSVGElement,
    host: FingerHost,
    takesPen: boolean,
  ) {
    this.element = element;
    this.host = host;
    this.takesPen = takesPen;
    this.on(element, 'pointerdown', (event) => this.pressed(event));
    this.on(element, 'pointermove', (event) => this.moved(event));
    this.on(element, 'pointerup', (event) => this.lifted(event));
    this.on(element, 'pointercancel', (event) => this.lost(event));
    this.on(element, 'lostpointercapture', (event) => {
      // Not when it goes from the element that the finger landed on to ours.
      if (event.target === element) this.lost(event);
    });
    // The browser then makes up no events of the mouse, and neither scrolls,
    // zooms, selects nor opens a menu. It comes after `pointerdown`.
    this.on(element, 'touchstart', (event) => {
      if (this.pen !== null) this.land(this.pen);
      if (this.held.size > 0) event.preventDefault();
    });
    this.on(element, 'contextmenu', (event) => {
      if (this.held.size === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    // Before the listener by which a drag of the mouse is dropped. The parts of
    // the page that lose focus come by here as well.
    this.on(window, 'blur', (event) => {
      if (event.target === event.currentTarget) this.breakOff();
    });
  }

  /** Calls nothing. */
  destroy(): void {
    clearTimeout(this.timer);
    this.listening.abort();
  }

  private on<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    type: K,
    handle: (event: GlobalEventHandlersEventMap[K]) => void,
  ): void {
    target.addEventListener(
      type,
      (event) =>
        this.host.guard(() => handle(event as GlobalEventHandlersEventMap[K])),
      { capture: true, passive: false, signal: this.listening.signal },
    );
  }

  private pressed(event: PointerEvent): void {
    const { pointerId: id, pointerType: type } = event;
    this.pen = null;
    const pen = type === 'pen' && this.takesPen;
    if (type !== 'touch' && !pen) return;
    const at = pointOf(event);
    const finger = { id, at, landed: at, node: this.host.nodeOn(event) };
    // Where a pen is a mouse, no `touchstart` follows.
    if (pen) this.pen = finger;
    else this.land(finger, event.isPrimary);
  }

  /** `alone`: the browser knows of no other finger. */
  private land(finger: Held, alone = false): void {
    this.pen = null;
    if (alone && this.held.size > 0) {
      // The end of the others was not seen.
      this.breakOff();
      this.held.clear();
      this.phase = 'idle';
    }
    this.held.set(finger.id, finger);
    // All that follows comes here, also from over a card and when the element
    // under the finger is drawn anew.
    this.element.setPointerCapture?.(finger.id);
    const { activeElement } = document;
    if (
      activeElement instanceof HTMLElement &&
      activeElement.matches(TEXT_FIELDS)
    ) {
      activeElement.blur();
    }

    const [one] = this.held.values();
    if (this.phase === 'idle') {
      this.phase = 'resting';
      this.rested = false;
      this.timer = setTimeout(
        () => this.host.guard(() => this.pressedLong(finger)),
        LONG_PRESS,
      );
    } else if (this.phase === 'resting') {
      clearTimeout(this.timer);
    } else if (this.phase === 'dragging' && one !== undefined) {
      this.phase = 'pinching';
      this.host.undo(one);
    }
  }

  private moved(event: PointerEvent): void {
    const finger = this.held.get(event.pointerId);
    if (finger === undefined) return;
    const at = pointOf(event);
    if (at.x === finger.at.x && at.y === finger.at.y) return;
    const [one, two] = this.held.values();
    const counts = finger === one || finger === two;
    if (one === undefined || !counts) return;
    if (this.phase === 'pinching' && two !== undefined) {
      const from = between(one.at, two.at);
      const apart = distance(one.at, two.at);
      finger.at = at;
      this.host.pinch(
        from,
        between(one.at, two.at),
        Math.max(1, distance(one.at, two.at)) / Math.max(1, apart),
      );
      return;
    }
    finger.at = at;
    if (this.phase === 'dragging') {
      this.host.drag(finger);
    } else if (
      this.phase === 'resting' &&
      distance(finger.landed, at) >= MOVE
    ) {
      clearTimeout(this.timer);
      this.lastTap = null;
      if (two !== undefined) {
        this.phase = 'pinching';
        return;
      }
      this.phase = 'dragging';
      this.host.take({ id: finger.id, at: finger.landed }, finger.node);
      this.host.drag(finger);
    }
  }

  private lifted(event: PointerEvent): void {
    // It may have moved since it was last heard of.
    this.moved(event);
    const finger = this.held.get(event.pointerId);
    if (finger === undefined) return;
    const { phase } = this;
    const [one = finger, two] = this.held.values();
    const counts = finger === one || finger === two;
    if (counts) {
      clearTimeout(this.timer);
      this.phase = 'spent';
    }
    this.release(finger.id);
    if (!counts) return;
    if (phase === 'dragging') this.host.drop(finger);
    else if (phase === 'resting') this.tapped(one, two);
  }

  private tapped(one: Held, two: Held | undefined): void {
    const { lastTap } = this;
    this.lastTap = null;
    const { nodeNear } = this.host;
    const finger = { id: one.id, at: one.landed };
    if (two !== undefined) {
      const node =
        one.node ??
        two.node ??
        nodeNear(one.landed) ??
        nodeNear(two.landed) ??
        nodeNear(between(one.landed, two.landed));
      this.host.tap(finger, node, true, 1);
      return;
    }
    if (this.rested) return;
    const node = one.node ?? nodeNear(one.landed);
    const time = performance.now();
    const again =
      lastTap !== null &&
      lastTap.node === node &&
      time - lastTap.time <= DOUBLE_TAP;
    if (!again) this.lastTap = { time, node };
    this.host.tap(finger, node, false, again ? 2 : 1);
  }

  private pressedLong({ id, landed, node }: Held): void {
    this.lastTap = null;
    const meant = node ?? this.host.nodeNear(landed);
    if (meant === null) {
      this.rested = true;
      return;
    }
    this.phase = 'spent';
    this.host.menu({ id, at: landed }, meant);
  }

  /** The events of this finger come here no longer. */
  private lost({ pointerId }: PointerEvent): void {
    if (!this.held.has(pointerId)) return;
    this.breakOff();
    this.release(pointerId);
  }

  private release(id: number): void {
    this.held.delete(id);
    if (this.held.size === 0) this.phase = 'idle';
  }

  private breakOff(): void {
    const { phase } = this;
    if (phase === 'idle') return;
    const [one] = this.held.values();
    clearTimeout(this.timer);
    this.lastTap = null;
    this.phase = 'spent';
    if (phase === 'dragging' && one !== undefined) this.host.undo(one);
  }
}

const pointOf = ({ clientX, clientY }: PointerEvent): Point => ({
  x: clientX,
  y: clientY,
});

const between = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
