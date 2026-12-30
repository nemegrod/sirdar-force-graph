import { describe, expect, it } from 'vitest';
import {
  boundary,
  flatten,
  inside,
  loopsOf,
  piecesOf,
  ribbon,
  sweep,
} from '../../src/core/data/plane.js';
import type { PlaneForm, Sweep } from '../../src/core/data/plane.js';

const STEPS = 1024;

const form = (d: string, evenOdd = false): PlaneForm => ({
  loops: flatten(d, 0.001),
  evenOdd,
});

/** A square by its left, upper corner and its side. */
const square = (x: number, y: number, side: number) =>
  `M${x} ${y}L${x + side} ${y}L${x + side} ${y + side}L${x} ${y + side}Z`;

/** The area of the spans that count, in the unit of the forms. */
function areaOf(
  { lines, strips, step }: Sweep,
  counts: (form: number) => boolean,
): number {
  const twice = strips.flatMap((spans, i) =>
    spans
      .filter(({ form: top }) => counts(top))
      .map(
        ({ x }) => (x[1] - x[0] + x[3] - x[2]) * (lines[i + 1]! - lines[i]!),
      ),
  );
  return (twice.reduce((sum, part) => sum + part, 0) / 2) * step * step;
}

function outerLoops(swept: Sweep): number[][] {
  const within = inside(swept);
  return loopsOf(boundary(swept, (strip, span) => within[strip]![span]!));
}

/** The shoelace area; with y downwards, below 0 for members on the left. */
function loopArea(loop: readonly number[], step: number): number {
  let twice = 0;
  for (let i = 0; i < loop.length; i += 2) {
    const j = (i + 2) % loop.length;
    twice += loop[i]! * loop[j + 1]! - loop[j]! * loop[i + 1]!;
  }
  return (twice / 2) * step * step;
}

describe('the sweep', () => {
  it('gives one loop for two forms that overlap, the last one on top', () => {
    const swept = sweep([form(square(0, 0, 4)), form(square(2, 2, 4))], STEPS);
    const loops = outerLoops(swept);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(16);
    expect(loopArea(loops[0]!, swept.step)).toBeCloseTo(-28, 1);
    expect(areaOf(swept, (top) => top === 0)).toBeCloseTo(12, 1);
    expect(areaOf(swept, (top) => top === 1)).toBeCloseTo(16, 1);
  });

  it('joins forms that share a side and parts those that do not touch', () => {
    const beside = sweep([form(square(0, 0, 2)), form(square(2, 0, 2))], STEPS);
    expect(outerLoops(beside)).toHaveLength(1);
    const apart = sweep([form(square(0, 0, 2)), form(square(3, 0, 2))], STEPS);
    expect(outerLoops(apart)).toHaveLength(2);
  });

  it.each([
    [false, 5],
    [true, 4],
  ])('reads a star that crosses itself, even-odd %s', (evenOdd, spikes) => {
    const point = (i: number) => {
      const angle = (i * 4 * Math.PI) / 5;
      return `${Math.sin(angle)} ${-Math.cos(angle)}`;
    };
    const star = `M${point(0)}L${[1, 2, 3, 4].map(point).join('L')}Z`;
    const swept = sweep([form(star, evenOdd)], STEPS);
    expect(outerLoops(swept)).toHaveLength(1);
    expect(outerLoops(swept)[0]).toHaveLength(20);
    // The area of the star, and of the pentagon in it.
    const [whole, middle] = [1.1226, 0.3469];
    const expected = spikes === 5 ? whole : whole - middle;
    expect(areaOf(swept, (top) => top === 0)).toBeCloseTo(expected, 2);
  });

  it('leaves a hole, and a form in the hole, out of the outer contour', () => {
    const ring = form(square(0, 0, 9) + square(2, 2, 5), true);
    const swept = sweep([ring, form(square(4, 4, 1))], STEPS);
    expect(outerLoops(swept)).toHaveLength(1);
    expect(areaOf(swept, (top) => top === 0)).toBeCloseTo(56, 1);
    expect(areaOf(swept, (top) => top === 1)).toBeCloseTo(1, 1);
    expect(areaOf(swept, (top) => top < 0)).toBeCloseTo(24, 1);
  });

  it('has no hole where another form covers it', () => {
    const ring = form(square(0, 0, 9) + square(2, 2, 5), true);
    const swept = sweep([form(square(1, 1, 7)), ring], STEPS);
    expect(areaOf(swept, (top) => top < 0)).toBe(0);
  });

  it('shuts a mouth that is only a point, and leaves a wider one open', () => {
    const notch = (width: number) =>
      form(`M0 0L4 0L4 4L0 4L0 ${2 + width}L2 3L2 1L0 2Z`);
    expect(inside(sweep([notch(0)], STEPS)).flat()).not.toContain(false);
    expect(inside(sweep([notch(0.5)], STEPS)).flat()).toContain(false);
  });

  it('takes the ribbons of a line as one, which shuts off what is in it', () => {
    const line = (d: string): PlaneForm => ({
      loops: piecesOf(d, 0.001).map((piece) => ribbon(piece, 0.1)),
      evenOdd: false,
    });
    const gapsOf = (d: string) => {
      const swept = sweep([line(d)], STEPS);
      expect(outerLoops(swept)).toHaveLength(1);
      return areaOf(swept, (top) => top < 0) > 1;
    };
    expect(gapsOf(square(0, 0, 4))).toBe(true);
    // One side is missing.
    expect(gapsOf('M0 0L4 0L4 4L0 4')).toBe(false);
    // A line without length is a dot.
    const dot = sweep([line('M1 1L1 1')], STEPS);
    expect(areaOf(dot, (top) => top === 0)).toBeCloseTo(0.04);
  });

  it('gives nothing for forms without an area', () => {
    const swept = sweep([form('M0 0L5 5L0 0Z'), form('M1 1L1 1Z')], STEPS);
    expect(outerLoops(swept)).toEqual([]);
    expect(swept.fills).not.toContain(true);
    expect(sweep([], STEPS).strips).toEqual([]);
  });

  it('says of a covered form that it fills something', () => {
    const swept = sweep([form(square(1, 1, 1)), form(square(0, 0, 4))], STEPS);
    expect(areaOf(swept, (top) => top === 0)).toBe(0);
    expect(swept.fills).toEqual([true, true]);
  });

  it('gets coarser, and ends, when every edge crosses every other', () => {
    const rays = Array.from({ length: 6000 }, (_, i) => {
      const angle = (i * 2.399963) % (2 * Math.PI);
      return `L${Math.cos(angle)} ${Math.sin(angle)}`;
    });
    const swept = sweep([form(`M1 0${rays.join('')}Z`)], 16_384);
    expect(swept.step).toBeGreaterThan(1 / 8_192);
    expect(outerLoops(swept).length).toBeGreaterThan(0);
    // Seconds on a busy build server.
  }, 60_000);
});
