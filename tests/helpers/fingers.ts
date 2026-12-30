/**
 * Fingers on a drawing, which jsdom does not have. After the landing every
 * event goes to the stage element, as its capture has it.
 */
import { beforeEach } from 'vitest';

interface Down {
  readonly stage: Element;
  readonly type: string;
  readonly isPrimary: boolean;
  x: number;
  y: number;
}

// The stage gives the events it makes the window as their `view`, as a browser
// does. jsdom's constructor rejects Vitest's `window`, so it is set afterwards.
globalThis.MouseEvent = class extends MouseEvent {
  constructor(type: string, { view = null, ...init }: MouseEventInit = {}) {
    super(type, init);
    Object.defineProperty(this, 'view', { value: view, configurable: true });
  }
};

const down = new Map<number, Down>();
beforeEach(() => down.clear());

function point(kind: string, id: number, target: Element): boolean {
  const { type, isPrimary, x, y } = down.get(id)!;
  return target.dispatchEvent(
    new PointerEvent(kind, {
      bubbles: true,
      cancelable: true,
      pointerId: id,
      pointerType: type,
      isPrimary,
      clientX: x,
      clientY: y,
    }),
  );
}

/** Lands; true when the browser makes up no events of the mouse from it. */
export function land(
  id: number,
  target: Element,
  x: number,
  y: number,
  { type = 'touch', touches = true, isPrimary = down.size === 0 } = {},
): boolean {
  const stage = target.closest('.sfg-svg, .sfg-3d') ?? target;
  down.set(id, { stage, type, isPrimary, x, y });
  point('pointerdown', id, target);
  if (!touches) return false;
  return !target.dispatchEvent(
    new Event('touchstart', { bubbles: true, cancelable: true }),
  );
}

export function move(id: number, x: number, y: number): void {
  const finger = down.get(id)!;
  Object.assign(finger, { x, y });
  point('pointermove', id, finger.stage);
}

function end(kind: string, id: number): void {
  const { stage } = down.get(id)!;
  point(kind, id, stage);
  point('lostpointercapture', id, stage);
  down.delete(id);
}

export const lift = (id: number) => end('pointerup', id);

/** As when the system takes the gesture for one of its own. */
export const breakOff = (id: number) => end('pointercancel', id);
