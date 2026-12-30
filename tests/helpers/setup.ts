/**
 * What jsdom lacks and every supported browser has: a `ResizeObserver` that reports a stage of 1000 by 700 and a `matchMedia` that
 * reports reduced motion, so that the graph is drawn settled.
 *
 * Both are assigned, not stubbed, so that `vi.unstubAllGlobals` keeps them.
 */
import { beforeEach } from 'vitest';

/**
 * How long to wait for what a loaded machine can take seconds over, such as a
 * first drawing or the load of 3D. The default of `waitFor` is one second.
 */
export const LOADED = { timeout: 20_000 } as const;

export const STAGE_SIZE = { width: 1000, height: 700 } as const;

type Size = { width: number; height: number };

const observers = new Set<StageObserver>();
const frames = new Set<number>();
const requestFrame = window.requestAnimationFrame.bind(window);
const cancelFrame = window.cancelAnimationFrame.bind(window);
let size: Size = STAGE_SIZE;
let reducedMotion = true;

class StageObserver implements ResizeObserver {
  readonly targets = new Set<Element>();
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element): void {
    this.targets.add(target);
    observers.add(this);
    // A browser reports the size after the call, not during it.
    setTimeout(() => this.report(target), 0);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
    observers.delete(this);
  }

  report(target: Element): void {
    if (!this.targets.has(target)) return;
    const entry = { target, contentRect: { ...size } } as ResizeObserverEntry;
    this.callback([entry], this);
  }
}

/** Reports another size to everything that is observed. */
export function reportStageSize(next: Size): void {
  size = next;
  for (const observer of observers) {
    for (const target of observer.targets) observer.report(target);
  }
}

/**
 * True while an animation frame is asked for and has not run. A layout run goes
 * on from frame to frame, so it is unfinished as long as this holds.
 */
export function framePending(): boolean {
  return frames.size > 0;
}

/** The elements that some observer still watches. */
export function observedElements(): Element[] {
  return [...observers].flatMap((observer) => [...observer.targets]);
}

export function setReducedMotion(value: boolean): void {
  reducedMotion = value;
}

globalThis.ResizeObserver = StageObserver;
globalThis.requestAnimationFrame = (callback) => {
  const id = requestFrame((time) => {
    frames.delete(id);
    callback(time);
  });
  frames.add(id);
  return id;
};
globalThis.cancelAnimationFrame = (id) => {
  frames.delete(id);
  cancelFrame(id);
};
window.matchMedia = (query: string) =>
  ({
    media: query,
    matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;

beforeEach(() => {
  observers.clear();
  frames.clear();
  size = STAGE_SIZE;
  reducedMotion = true;
});
