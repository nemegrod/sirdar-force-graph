/*
 * The plates that pictures are in 3D, as triangles; pure. A plate has radius 1
 * and thickness 1, its middle at 0 and y upwards.
 */
import type { Drawing } from '../core/data/forms.js';
import { boxOf, flatten, sweep } from '../core/data/plane.js';
import type { Span } from '../core/data/plane.js';

/** Of the grid, for half the box: finer than a pixel at the largest zoom. */
const STEPS = 2_048;
/** The share of that half by which a curve may miss its pieces. */
const TOLERANCE = 1 / 500;

export interface Solid {
  /** Three corners for each triangle, counterclockwise from outside. */
  readonly positions: Float32Array;
  /** The same on all corners of a triangle, so that it is flat. */
  readonly normals: Float32Array;
  /** For each corner the place of its form; an edge has that of the form at it. */
  readonly fills: Float32Array;
  /** Of the forms. */
  readonly colours: readonly string[];
}

const made = new WeakMap<Drawing, Solid>();

/** The plate of a drawing, made once. It has no triangles if nothing is filled. */
export function solidOf(drawing: Drawing): Solid {
  let solid = made.get(drawing);
  if (solid === undefined) {
    solid = plateOf(drawing);
    made.set(drawing, solid);
  }
  return solid;
}

/** In the plane, x and y. */
type Corner = readonly [number, number];

/**
 * No part of a face lies over another, so that nothing flickers: a form has no
 * triangles where another covers it. Neighbouring triangles share whole edges,
 * so that no gap shows between them.
 */
function plateOf({ forms }: Drawing): Solid {
  // The ends of the curves are enough to say how fine their pieces must be.
  const { half } = boxOf(forms.flatMap(({ d }) => flatten(d, Infinity)));
  const swept = sweep(
    forms.map(({ d, evenOdd }) => ({
      loops: flatten(d, half * TOLERANCE),
      evenOdd,
    })),
    STEPS,
  );
  const { lines, strips, origin, step } = swept;
  const positions: number[] = [];
  const normals: number[] = [];
  const fills: number[] = [];

  /** From the grid, where y runs down. */
  const place = (x: number, y: number): Corner => [
    origin[0] + x * step,
    -(origin[1] + y * step),
  ];
  const triangle = (
    corners: readonly (readonly [...Corner, z: number])[],
    normal: readonly [number, number, number],
    fill: number,
  ) => {
    for (const corner of corners) {
      positions.push(...corner);
      normals.push(...normal);
      fills.push(fill);
    }
  };
  /** On both faces; the other order of the corners faces the other way. */
  const both = (a: Corner, b: Corner, c: Corner, fill: number) => {
    triangle(
      [a, b, c].map(([x, y]) => [x, y, 0.5]),
      [0, 0, 1],
      fill,
    );
    triangle(
      [a, c, b].map(([x, y]) => [x, y, -0.5]),
      [0, 0, -1],
      fill,
    );
  };

  /** For each line every x at which a span above or below it ends. */
  const stops = lines.map((_, line) => {
    const above = (strips[line - 1] ?? []).flatMap(({ x }) => [x[2], x[3]]);
    const below = (strips[line] ?? []).flatMap(({ x }) => [x[0], x[1]]);
    return [...new Set([...above, ...below])].sort((a, b) => a - b);
  });
  const between = (line: number, left: number, right: number) =>
    stops[line]!.filter((x) => x >= left && x <= right);

  /** An edge of the plate; the filled side is on the left. */
  const wall = (from: Corner, to: Corner, fill: number) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dy);
    const normal = [dy / length, -dx / length, 0] as const;
    triangle(
      [
        [...from, -0.5],
        [...to, -0.5],
        [...to, 0.5],
      ],
      normal,
      fill,
    );
    triangle(
      [
        [...from, -0.5],
        [...to, 0.5],
        [...from, 0.5],
      ],
      normal,
      fill,
    );
  };

  strips.forEach((spans, strip) => {
    const isGap = (span: number) => (spans[span]?.form ?? -1) < 0;
    const at = (line: number) => (stop: number) => place(stop, lines[line]!);
    spans.forEach(({ form, x }, span) => {
      if (form < 0) return;
      const upper = between(strip, x[0], x[1]);
      const lower = between(strip + 1, x[2], x[3]);
      const top = upper.map(at(strip));
      const bottom = lower.map(at(strip + 1));
      // From left to right, each time to the nearer of the two next points.
      for (let i = 0, j = 0; i + 1 < top.length || j + 1 < bottom.length;) {
        const onTop =
          j + 1 >= bottom.length ||
          (i + 1 < top.length && upper[i + 1]! <= lower[j + 1]!);
        const next = onTop ? top[i + 1]! : bottom[j + 1]!;
        both(top[i]!, bottom[j]!, next, form);
        if (onTop) i += 1;
        else j += 1;
      }
      if (isGap(span - 1)) wall(top[0]!, bottom[0]!, form);
      if (isGap(span + 1)) wall(bottom.at(-1)!, top.at(-1)!, form);
    });
  });

  // Level edges: where only one of the two strips at a line is filled.
  lines.forEach((y, line) => {
    const ends = stops[line]!;
    const above = formsAlong(ends, strips[line - 1] ?? [], 2);
    const below = formsAlong(ends, strips[line] ?? [], 0);
    above.forEach((over, i) => {
      const under = below[i]!;
      const [left, right] = [place(ends[i]!, y), place(ends[i + 1]!, y)];
      if (over >= 0 && under < 0) wall(left, right, over);
      if (over < 0 && under >= 0) wall(right, left, under);
    });
  });

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    fills: new Float32Array(fills),
    colours: forms.map(({ fill }) => fill),
  };
}

/**
 * The form between each two neighbouring stops, -1 for none, on the line where
 * the spans have their x at `side`: 0 above them, 2 below. Every end of a span
 * is a stop.
 */
function formsAlong(
  stops: readonly number[],
  spans: readonly Span[],
  side: 0 | 2,
): number[] {
  let at = 0;
  return stops.slice(1).map((end) => {
    while (at < spans.length && spans[at]!.x[side === 0 ? 1 : 3] < end) at += 1;
    const span = spans[at];
    return span !== undefined && span.x[side] < end ? span.form : -1;
  });
}
