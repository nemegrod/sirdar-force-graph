/*
 * The area that a line of a picture covers, for a plate; pure. It is given as
 * loops that overlap and all turn the same way, so that by the nonzero rule they
 * are one area.
 */
import type { DrawnLine } from '../core/data/forms.js';

/** A vector or a point. */
type Pair = readonly [x: number, y: number];

/** The farthest tip of a corner, over half the width; beyond it is cut off. */
const MITER_LIMIT = 4;

/**
 * Along each of the loops, `half` to either side. One that is not `closed` has
 * two ends in place of its last piece. What is round misses the circle by at most
 * `tolerance`.
 */
export function outlineOf(
  loops: readonly (readonly number[])[],
  closed: readonly boolean[],
  half: number,
  join: DrawnLine['join'],
  cap: DrawnLine['cap'],
  tolerance: number,
): number[][] {
  const areas: number[][] = [];
  /** The turn at which a piece of a round corner is so far from the circle. */
  const roundStep = Math.min(
    Math.PI / 4,
    2 * Math.acos(1 - Math.min(1, tolerance / half)),
  );

  /**
   * What lies between two directions from a point, on the outer side of a corner
   * or past an end. Both have the length `half`. It shares both sides with the
   * pieces that meet there, so that the rounding opens no seam.
   */
  const wedge = (
    at: Pair,
    from: Pair,
    to: Pair,
    look: DrawnLine['join'] | 'square',
  ) => {
    const between: Pair[] = [];
    const cosine = (from[0] * to[0] + from[1] * to[1]) / (half * half);
    if (look === 'round') {
      const angle = Math.acos(Math.min(1, Math.max(-1, cosine)));
      const steps = Math.ceil(angle / roundStep);
      for (let i = 1; i < steps; i += 1) {
        const [cos, sin] = [
          Math.cos((angle * i) / steps),
          Math.sin((angle * i) / steps),
        ];
        between.push([
          from[0] * cos + from[1] * sin,
          from[1] * cos - from[0] * sin,
        ]);
      }
    } else if (look === 'square') {
      const [x, y] = [from[1], -from[0]];
      between.push([from[0] + x, from[1] + y], [to[0] + x, to[1] + y]);
    } else if (look === 'miter' && 2 <= MITER_LIMIT ** 2 * (1 + cosine)) {
      const share = 1 / (1 + cosine);
      between.push([(from[0] + to[0]) * share, (from[1] + to[1]) * share]);
    }
    areas.push([
      ...at,
      ...[from, ...between, to].flatMap(([x, y]) => [at[0] + x, at[1] + y]),
    ]);
  };

  loops.forEach((loop, index) => {
    const points: Pair[] = [];
    for (let i = 0; i < loop.length; i += 2) {
      const point = [loop[i]!, loop[i + 1]!] as const;
      // Without a length a piece has no direction.
      if (!isSame(points.at(-1), point)) points.push(point);
    }
    const isClosed = closed[index] === true && points.length > 1;
    if (isClosed) {
      if (isSame(points[0], points.at(-1)!)) points.pop();
      points.push(points[0]!);
    }

    /** For each piece the way to its side, `half` long. */
    const sides = points.slice(1).map(([x, y], i): Pair => {
      const [dx, dy] = [x - points[i]![0], y - points[i]![1]];
      const share = half / Math.hypot(dx, dy);
      return [-dy * share, dx * share];
    });
    sides.forEach(([x, y], i) => {
      const [a, b] = [points[i]!, points[i + 1]!];
      areas.push([
        ...[a[0] + x, a[1] + y, b[0] + x, b[1] + y, ...b],
        ...[b[0] - x, b[1] - y, a[0] - x, a[1] - y, ...a],
      ]);

      const next = sides[i + 1] ?? (isClosed ? sides[0] : undefined);
      if (next === undefined) return;
      const turn = x * next[1] - y * next[0];
      if (turn < 0) wedge(b, [x, y], next, join);
      else if (turn > 0 || x * next[0] + y * next[1] < 0) {
        wedge(b, [-next[0], -next[1]], [-x, -y], join);
      }
    });

    if (isClosed || cap === 'butt') return;
    // A line without any length has its two ends, which make a dot.
    const upright: Pair = [0, half];
    const [first, last] = [sides[0] ?? upright, sides.at(-1) ?? upright];
    wedge(points.at(-1)!, last, [-last[0], -last[1]], cap);
    wedge(points[0]!, [-first[0], -first[1]], first, cap);
  });
  return areas;
}

const isSame = (a: Pair | undefined, b: Pair) =>
  a !== undefined && a[0] === b[0] && a[1] === b[1];
