/** The area of a line, as large as it is drawn with each corner and end. */
import { expect, it } from 'vitest';
import { outlineOf } from '../../src/3d/outline.js';
import { sweep } from '../../src/core/data/plane.js';

/** Of what the loops cover together. */
function areaOf(loops: readonly (readonly number[])[]): number {
  const { lines, strips, step } = sweep([{ loops, evenOdd: false }], 4096);
  let twice = 0;
  strips.forEach((spans, i) => {
    for (const { form, x } of spans) {
      const width = x[1] - x[0] + x[3] - x[2];
      if (form >= 0) twice += width * (lines[i + 1]! - lines[i]!);
    }
  });
  return (twice / 2) * step * step;
}
/** Twice what each loop goes round, with a sign for the way it turns. */
const turnOf = (loop: readonly number[]) =>
  loop.reduce((sum, value, i) => {
    const next = loop[(i + (i % 2 === 0 ? 3 : 1)) % loop.length]!;
    return sum + (i % 2 === 0 ? value * next : -value * next);
  }, 0);

const CORNER = [0, 0, 10, 0, 10, 10];
/** How far what is round may be from its circle. */
const FINE = 0.002;
const HALF_ROUND = Math.PI / 2;

it.each([
  ['miter', 'butt', 40 + 1],
  ['bevel', 'butt', 40 + 0.5],
  ['round', 'butt', 40 + Math.PI / 4],
  ['miter', 'square', 40 + 1 + 2 * 2],
  ['miter', 'round', 40 + 1 + 2 * HALF_ROUND],
] as const)('covers a corner of %s with ends of %s', (join, cap, area) => {
  // Each way round, two pieces of 10 by 2 that share a square of 1.
  for (const loop of [CORNER, [10, 10, 10, 0, 0, 0]]) {
    const outline = outlineOf([loop], [false], 1, join, cap, FINE);
    expect(areaOf(outline)).toBeCloseTo(area - 1, 1);
    for (const each of outline) expect(turnOf(each)).toBeLessThan(0);
  }
});

it('goes round a closed line, and cuts a corner that is too sharp', () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  for (const loop of [square, [...square, 0, 0]]) {
    const outline = outlineOf([loop], [true], 1, 'miter', 'round', FINE);
    expect(areaOf(outline)).toBeCloseTo(144 - 64, 1);
  }
  const farthest = (x: number) =>
    Math.max(
      ...outlineOf([[0, 0, 10, 0, 0, x]], [false], 1, 'miter', 'butt', FINE)
        .flat()
        .filter((_, i) => i % 2 === 0),
    );
  // The tip is 1 / sin(angle / 2) from the corner; 4 is the most.
  expect(farthest(6)).toBeGreaterThan(13);
  expect(farthest(4)).toBeLessThan(11.1);
});

it('is a dot where a line has no length, and turns back on itself', () => {
  const dot = [3, 3, 3, 3];
  const areas = (['butt', 'square', 'round'] as const).map((cap) =>
    areaOf(outlineOf([dot], [false], 1, 'miter', cap, FINE)),
  );
  expect(areas[0]).toBe(0);
  expect(areas[1]).toBeCloseTo(4, 1);
  expect(areas[2]).toBeCloseTo(Math.PI, 1);
  const back = outlineOf(
    [[0, 0, 10, 0, 5, 0]],
    [false],
    1,
    'round',
    'butt',
    FINE,
  );
  expect(areaOf(back)).toBeCloseTo(20 + HALF_ROUND, 1);
});
