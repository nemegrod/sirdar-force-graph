// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Fingers } from '../../src/core/stage/fingers.js';
import type { FingerHost } from '../../src/core/stage/fingers.js';
import { breakOff, land, lift, move } from '../helpers/fingers.js';

let calls: unknown[][] = [];
let near: string | null = null;
let stage: HTMLElement;
let nodes: Record<'a' | 'b', HTMLElement>;
let fingers: Fingers;

const record =
  (name: string) =>
  (...args: unknown[]) =>
    void calls.push([
      name,
      ...args.map((each) =>
        typeof each === 'object' && each !== null && 'id' in each
          ? { ...(each as { id: number; at: object }).at }
          : each,
      ),
    ]);
const host: FingerHost = {
  guard: (run) => run(),
  nodeOn: ({ target }) => (target as HTMLElement).dataset.node ?? null,
  nodeNear: () => near,
  tap: record('tap'),
  menu: record('menu'),
  take: record('take'),
  drag: record('drag'),
  drop: record('drop'),
  undo: record('undo'),
  pinch: record('pinch'),
};
const told = () => calls.splice(0);
const names = () => told().map(([name]) => name);
const at = (x: number, y: number) => ({ x, y });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  document.body.innerHTML =
    '<div class="sfg-3d"><i data-node="a"></i><i data-node="b"></i></div>';
  stage = document.querySelector('div')!;
  const [a, b] = document.querySelectorAll('i');
  nodes = { a: a!, b: b! };
  calls = [];
  near = null;
  fingers = new Fingers(stage, host, true);
});
afterEach(() => {
  fingers.destroy();
  vi.useRealTimers();
});

function tap(target: Element) {
  expect(land(1, target, 10, 10)).toBe(true);
  lift(1);
}

it('tells a tap at once, and of two on the same node a double tap', () => {
  tap(nodes.a);
  expect(told()).toEqual([['tap', at(10, 10), 'a', false, 1]]);
  vi.advanceTimersByTime(300);
  tap(nodes.a);
  tap(nodes.a);
  tap(nodes.b);
  vi.advanceTimersByTime(351);
  tap(nodes.b);
  expect(told().map(([, , node, , count]) => [node, count])).toEqual([
    ['a', 2],
    ['a', 1],
    ['b', 1],
    ['b', 1],
  ]);

  // Beside every node, and less than 10 px of movement.
  near = 'b';
  land(1, stage, 10, 10);
  move(1, 19, 10);
  lift(1);
  expect(told()).toEqual([['tap', at(10, 10), 'b', false, 2]]);
  near = null;
  tap(stage);
  expect(told()).toEqual([['tap', at(10, 10), null, false, 1]]);
});

it('asks for one menu after a long press, whose release does nothing', () => {
  land(1, nodes.a, 10, 10);
  vi.advanceTimersByTime(499);
  expect(told()).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(told()).toEqual([['menu', at(10, 10), 'a']]);
  const own = new Event('contextmenu', { bubbles: true, cancelable: true });
  const seen = vi.fn();
  stage.addEventListener('contextmenu', seen);
  nodes.a.dispatchEvent(own);
  expect(own.defaultPrevented).toBe(true);
  expect(seen).not.toHaveBeenCalled();
  move(1, 90, 10);
  lift(1);
  expect(told()).toEqual([]);

  // Where there is no node it is no tap either, but can still become a drag.
  land(1, stage, 10, 10);
  vi.advanceTimersByTime(500);
  lift(1);
  expect(told()).toEqual([]);
  land(1, stage, 10, 10);
  vi.advanceTimersByTime(500);
  move(1, 30, 10);
  lift(1);
  expect(names()).toEqual(['take', 'drag', 'drop']);
});

it('takes a node where the finger landed, and drops it', () => {
  land(1, nodes.a, 10, 10);
  move(1, 20, 10);
  nodes.a.remove();
  move(1, 50, 40);
  lift(1);
  expect(told()).toEqual([
    ['take', at(10, 10), 'a'],
    ['drag', at(20, 10)],
    ['drag', at(50, 40)],
    ['drop', at(50, 40)],
  ]);
  vi.advanceTimersByTime(1000);
  expect(told()).toEqual([]);
});

it('takes two fingers as Shift when they tap, else as a pinch', () => {
  land(1, stage, 10, 10);
  land(2, nodes.b, 110, 10);
  lift(2);
  lift(1);
  expect(told()).toEqual([['tap', at(10, 10), 'b', true, 1]]);

  land(1, nodes.a, 0, 0);
  land(2, stage, 100, 0);
  vi.advanceTimersByTime(1000);
  move(2, 120, 0);
  expect(told()).toEqual([]);
  move(2, 180, 0);
  move(1, 0, 20);
  expect(told()).toEqual([
    ['pinch', at(60, 0), at(90, 0), 1.5],
    ['pinch', at(90, 0), at(90, 10), Math.hypot(180, 20) / 180],
  ]);
  // A third does nothing, nor does what is left of the two.
  land(3, nodes.b, 300, 0);
  move(3, 400, 0);
  lift(3);
  lift(1);
  move(2, 300, 0);
  lift(2);
  expect(told()).toEqual([]);
  tap(nodes.a);
  expect(names()).toEqual(['tap']);
});

it('undoes a drag for a second finger, and then pinches', () => {
  land(1, nodes.a, 0, 0);
  move(1, 20, 0);
  land(2, stage, 120, 0);
  move(2, 220, 0);
  lift(1);
  lift(2);
  expect(told()).toEqual([
    ['take', at(0, 0), 'a'],
    ['drag', at(20, 0)],
    ['undo', at(20, 0)],
    ['pinch', at(70, 0), at(120, 0), 2],
  ]);
});

it.each([
  ['the system', () => breakOff(1)],
  ['the window that is left', () => window.dispatchEvent(new Event('blur'))],
])('undoes a drag that is broken off by %s', (_, end) => {
  land(1, nodes.a, 0, 0);
  move(1, 20, 0);
  told();
  end();
  expect(names()).toEqual(['undo']);
  // The end of the finger was not seen; the next one begins anew.
  land(5, nodes.a, 10, 10, { isPrimary: true });
  lift(5);
  expect(names()).toEqual(['tap']);
});

it('takes a pen only where the browser treats it as a finger', () => {
  land(1, nodes.a, 10, 10, { type: 'pen', touches: false });
  move(1, 50, 10);
  lift(1);
  expect(told()).toEqual([]);
  expect(land(1, nodes.a, 10, 10, { type: 'pen' })).toBe(true);
  lift(1);
  expect(names()).toEqual(['tap']);
  land(1, nodes.a, 10, 10, { type: 'mouse', touches: false });
  lift(1);
  expect(told()).toEqual([]);
});

it('leaves a text field, and is silent once destroyed', () => {
  const field = document.createElement('input');
  document.body.append(field);
  field.focus();
  land(1, nodes.a, 10, 10);
  expect(document.activeElement).toBe(document.body);
  fingers.destroy();
  vi.advanceTimersByTime(500);
  move(1, 50, 10);
  lift(1);
  expect(told()).toEqual([]);
});
