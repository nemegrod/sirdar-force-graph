/** Opens graphs in the page and acts on them as a browser and a user do. */
import { expect, vi } from 'vitest';
import { createForceGraph } from '../../src/core/index.js';
import type { GraphOptions } from '../../src/core/index.js';
import { bakery } from './graphs.js';
import { framePending } from './setup.js';

let ends: (() => void)[] = [];

/** A graph in an element of its own; the bakery when no data is given. */
export function make(options: Partial<GraphOptions> = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const graph = createForceGraph(element, { ...bakery(), ...options });
  ends.push(() => {
    graph.destroy();
    element.remove();
  });
  return { element, graph };
}

/** The same, once it is drawn and settled. */
export async function open(options: Partial<GraphOptions> = {}) {
  const made = make(options);
  await vi.waitFor(() => expect(made.graph.state().drawn).toBe(true), {
    // The large graph takes longer than 20 s on a loaded machine.
    timeout: 60_000,
  });
  await settle();
  return made;
}

export function closeAll(): void {
  for (const end of ends) end();
  ends = [];
  document.body.replaceChildren();
}

/** Waits until a change is told and drawn. */
export async function settle(): Promise<void> {
  // Two steps of two microtasks, and another change that follows from them.
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}

export const pause = (ms = 0) => new Promise((done) => setTimeout(done, ms));

export const svg = () => document.querySelector<SVGSVGElement>('svg.sfg-svg')!;
export const nodes = () => [
  ...document.querySelectorAll<SVGGElement>('g.sfg-node'),
];
export const nameOf = (element: Element) =>
  element.getAttribute('aria-label')!.split(',')[0]!;
export const names = () => nodes().map(nameOf).sort();
export const node = (name: string) =>
  nodes().find((each) => nameOf(each) === name)!;
export const numbers = (text: string) =>
  text.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);
export const at = (name: string) =>
  numbers(node(name).getAttribute('transform')!) as [number, number];
export const places = () =>
  new Map(
    nodes().map((each) => [nameOf(each), each.getAttribute('transform')!]),
  );
export const transform = () =>
  document.querySelector('g.sfg-view')!.getAttribute('transform')!;
export function camera() {
  const [x, y, k] = numbers(transform()) as [number, number, number];
  return { x, y, k };
}
export const marked = (state: string) =>
  nodes()
    .filter((each) => each.classList.contains(state))
    .map(nameOf)
    .sort();
export const announced = () =>
  document.querySelector('.sfg-announcer')!.textContent;
export const tooltip = () => document.querySelector('.sfg-tooltip');
export const tooltipLines = () =>
  [...(tooltip()?.children ?? [])].map((line) => line.textContent);

/** Waits until a run that is computed without drawing has been drawn. */
export async function settled(): Promise<void> {
  await settle();
  // What a timer starts, such as the report of a size, has started by then.
  await pause(60);
  // Until the run ends nothing has moved, however long a loaded machine takes.
  await vi.waitFor(() => expect(framePending()).toBe(false), {
    interval: 10,
    timeout: 60_000,
  });
  await vi.waitFor(
    async () => {
      const last = JSON.stringify([...places(), transform()]);
      await pause(40);
      expect(JSON.stringify([...places(), transform()])).toBe(last);
    },
    { interval: 10, timeout: 10000 },
  );
}

/** `view` is set afterwards: jsdom's constructor rejects Vitest's `window`. */
export function mouse(
  type: string,
  target: EventTarget,
  x = 100,
  y = 100,
  more: MouseEventInit = {},
): boolean {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    ...more,
  });
  Object.defineProperty(event, 'view', { value: window });
  return target.dispatchEvent(event);
}

/** Presses the primary button on a node and moves, without a release. */
export function hold(name: string, dx: number, dy: number): void {
  mouse('mousedown', node(name), 100, 100, { buttons: 1 });
  mouse('mousemove', window, 100 + dx, 100 + dy, { buttons: 1 });
}

export async function release(dx: number, dy: number): Promise<void> {
  mouse('mouseup', window, 100 + dx, 100 + dy);
  // `d3-drag` takes clicks away until the next timer.
  await pause(5);
  await settle();
}

export async function drag(name: string, dx: number, dy: number) {
  hold(name, dx, dy);
  await release(dx, dy);
}

/** A press, a move of `dx`, a release and the click a browser then sends. */
export async function press(target: Element, dx = 0, detail = 1) {
  mouse('mousedown', target, 100, 100, { buttons: 1, detail });
  if (dx !== 0) mouse('mousemove', window, 100 + dx, 100, { buttons: 1 });
  mouse('mouseup', dx === 0 ? target : window, 100 + dx, 100, { detail });
  mouse('click', target, 100 + dx, 100, { detail });
  await pause();
  await settle();
}

export async function doubleClick(name: string) {
  const target = node(name);
  await press(target, 0, 1);
  await press(target, 0, 2);
  mouse('dblclick', target, 100, 100, { detail: 2 });
  await settle();
}

/** True when the browser would still act on the key. */
export async function key(name: string, more: KeyboardEventInit = {}) {
  const left = (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...more,
    }),
  );
  await settle();
  return left;
}

export function wheel(deltaY: number, more: WheelEventInit = {}): boolean {
  return svg().dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY,
      ...more,
    }),
  );
}

/** Zooms to a level by one wheel turn, by the factor of `d3-zoom`. */
export function zoomTo(k: number): void {
  wheel(-Math.log2(k / camera().k) / 0.002, { clientX: 200, clientY: 150 });
  expect(camera().k).toBeCloseTo(k);
}
