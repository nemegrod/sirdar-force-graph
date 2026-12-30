import type { Drawing, DrawnLine } from '../data/forms.js';
import { piecesOf } from '../data/plane.js';
import type { Segment } from '../data/plane.js';

/** The share of the unit of a drawing by which a curve may miss its pieces. */
const TOLERANCE = 1 / 500;
/** What a ring round lines may take, in points of its grid. */
const MOST_POINTS = 30_000_000;

type Form = Drawing['forms'][number];

/** The line of a form by its straight pieces, in the unit of the drawing. */
interface Line {
  readonly d: string;
  readonly drawn: DrawnLine;
  readonly pieces: readonly Segment[];
  readonly length: number;
  /** The distance of its farthest point from the middle. */
  readonly far: number;
  /** The y of its lowest point. */
  readonly low: number;
}

const edgesByDrawing = new WeakMap<Drawing, readonly Segment[]>();
const linesByDrawing = new WeakMap<Drawing, ReadonlyMap<Form, Line>>();
const ringsByDrawing = new WeakMap<Drawing, Map<string, string>>();

/** The edges of the outer contour, read once for each drawing. */
function edgesOf(drawing: Drawing): readonly Segment[] {
  let edges = edgesByDrawing.get(drawing);
  if (edges === undefined) {
    edges = drawing.outer.split('Z').flatMap((loop) => {
      const numbers = (loop.match(/-?[\d.]+/g) ?? []).map(Number);
      return numbers.flatMap((x, i): Segment[] => {
        if (i % 2 !== 0) return [];
        const next = (i + 2) % numbers.length;
        return [[x, numbers[i + 1]!, numbers[next]!, numbers[next + 1]!]];
      });
    });
    edgesByDrawing.set(drawing, edges);
  }
  return edges;
}

/**
 * Half the width and half the height of the outer contour, which lies round the
 * middle, in the unit of the drawing.
 */
export function edgeBox(drawing: Drawing): readonly [number, number] {
  let [across, down] = [0, 0];
  for (const [x, y] of edgesOf(drawing)) {
    across = Math.max(across, Math.abs(x));
    down = Math.max(down, Math.abs(y));
  }
  return [across, down];
}

/** The lines of a drawing by their forms, read once for each drawing. */
function linesOf(drawing: Drawing): ReadonlyMap<Form, Line> {
  let lines = linesByDrawing.get(drawing);
  if (lines === undefined) {
    const read = new Map<Form, Line>();
    for (const form of drawing.forms) {
      if (form.line === undefined) continue;
      const pieces = piecesOf(form.d, TOLERANCE);
      let [length, far, low] = [0, 0, -Infinity];
      for (const [x1, y1, x2, y2] of pieces) {
        length += Math.hypot(x2 - x1, y2 - y1);
        far = Math.max(far, Math.hypot(x1, y1), Math.hypot(x2, y2));
        low = Math.max(low, y1, y2);
      }
      const { d, line: drawn } = form;
      read.set(form, { d, drawn, pieces, length, far, low });
    }
    linesByDrawing.set(drawing, (lines = read));
  }
  return lines;
}

/** In px at a size of the node. */
const widthOf = ({ width, fixed }: DrawnLine, size: number) =>
  fixed ? width : width * size;

/**
 * How far from the middle of a picture, in px, a line that comes in from a
 * direction first meets a form or a line of it; its size when it meets none.
 */
export function reach(
  drawing: Drawing,
  size: number,
  dx: number,
  dy: number,
): number {
  let farthest = 0;
  for (const edge of edgesOf(drawing)) {
    farthest = Math.max(farthest, crossing(dx, dy, edge));
  }
  const away = Math.hypot(dx, dy);
  for (const { drawn, pieces } of linesOf(drawing).values()) {
    const half = widthOf(drawn, size) / size / 2;
    for (const piece of pieces) {
      const [x1, y1, x2, y2] = piece;
      const first = (dx * y1 - dy * x1) / away;
      const second = (dx * y2 - dy * x2) / away;
      if (Math.min(first, second) > half || Math.max(first, second) < -half) {
        continue;
      }
      // Round at both ends, and between them its two sides.
      for (const [x, y, beside] of [
        [x1, y1, first],
        [x2, y2, second],
      ] as const) {
        if (Math.abs(beside) > half) continue;
        const along = (x * dx + y * dy) / away;
        farthest = Math.max(
          farthest,
          along + Math.sqrt(half * half - beside * beside),
        );
      }
      const share = half / (Math.hypot(x2 - x1, y2 - y1) || 1);
      const [outX, outY] = [(y1 - y2) * share, (x2 - x1) * share];
      for (const side of [1, -1]) {
        const [x, y] = [outX * side, outY * side];
        const edge = [x1 + x, y1 + y, x2 + x, y2 + y] as const;
        farthest = Math.max(farthest, crossing(dx, dy, edge));
      }
    }
  }
  return size * (farthest || 1);
}

/** How far out an edge crosses the ray in a direction; 0 when it does not. */
function crossing(dx: number, dy: number, [x1, y1, x2, y2]: Segment): number {
  // On which side of the ray the two ends lie, and how far.
  const first = dx * y1 - dy * x1;
  const second = dx * y2 - dy * x2;
  if (first < 0 === second < 0) return 0;
  const share = first / (first - second);
  const x = x1 + (x2 - x1) * share;
  const y = y1 + (y2 - y1) * share;
  return (x * dx + y * dy) / Math.hypot(dx, dy);
}

/** How far in px the lines go beyond the circle with the radius `size`. */
export function overhang(drawing: Drawing, size: number): number {
  let most = 0;
  for (const { drawn, far } of linesOf(drawing).values()) {
    most = Math.max(most, far * size + widthOf(drawn, size) / 2 - size);
  }
  return most;
}

/** The y in px of the lowest point, that of the lines included. */
export function lowest(drawing: Drawing, size: number): number {
  let most = drawing.bottom * size;
  for (const { drawn, low } of linesOf(drawing).values()) {
    most = Math.max(most, low * size + widthOf(drawn, size) / 2);
  }
  return most;
}

/**
 * What the band and the line of a pin run round: the outer contour, whose width
 * is 0, and the lines, those of one width in px as one path.
 */
export function bandsOf(
  drawing: Drawing,
  size: number,
): readonly { readonly d: string; readonly width: number }[] {
  const paths = new Map<number, string[]>();
  for (const { d, drawn } of linesOf(drawing).values()) {
    const width = widthOf(drawn, size);
    const same = paths.get(width);
    if (same === undefined) paths.set(width, [d]);
    else same.push(d);
  }
  return [
    { d: drawing.outer, width: 0 },
    ...[...paths].map(([width, all]) => ({ d: all.join(''), width })),
  ];
}

/** Into how many dashes and gaps the pattern of a form cuts its line. */
export function dashCount(drawing: Drawing, form: Form, size: number): number {
  const line = linesOf(drawing).get(form);
  if (line?.drawn.dash === undefined) return 0;
  const { dash, fixed } = line.drawn;
  const pattern = dash.reduce((sum, each) => sum + each, 0);
  return (line.length * (fixed ? size : 1) * dash.length) / pattern;
}

/**
 * The path in px of a ring at an even distance from the outer contour and the
 * lines. Notches that it cannot enter are bridged, and rings that would cross
 * are one.
 */
export function ringPath(
  drawing: Drawing,
  size: number,
  distance: number,
): string {
  let rings = ringsByDrawing.get(drawing);
  if (rings === undefined) ringsByDrawing.set(drawing, (rings = new Map()));
  const key = `${size} ${distance}`;
  let ring = rings.get(key);
  if (ring === undefined) {
    ring = makeRing(drawing, size, distance);
    rings.set(key, ring);
  }
  return ring;
}

function makeRing(drawing: Drawing, size: number, distance: number): string {
  const whole = size + overhang(drawing, size);
  const step = Math.max(distance / 8, whole / 256);
  /** Beyond this from the contour no distance is needed. */
  const near = distance + 2 * step;
  // Points of a grid; all at its rim are farther away than the ring.
  const half = Math.ceil((whole + near) / step);
  const count = 2 * half + 1;
  const distances = new Float32Array(count * count).fill(Infinity);
  const write = (edges: readonly Segment[], thick: number) => {
    for (const edge of edges) {
      const [x1, y1, x2, y2] = edge.map(
        (value) => (value * size) / step + half,
      );
      writeNear(distances, count, [x1!, y1!, x2!, y2!], near / step, thick);
    }
  };
  write(edgesOf(drawing), 0);
  let points = 0;
  for (const { drawn, pieces, length } of linesOf(drawing).values()) {
    const thick = widthOf(drawn, size) / 2 / step;
    const across = 2 * (thick + near / step);
    points += across * (pieces.length * across + (length * size) / step);
    // Far more than any picture that can be made out has.
    if (points > MOST_POINTS) return roundPath(whole + distance);
    write(pieces, thick);
  }
  const level = distance / step;

  // What is reached from a corner without coming nearer than the ring.
  const reached = new Uint8Array(count * count);
  const waiting = [0];
  reached[0] = 1;
  for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
    const across = at % count;
    for (const next of [
      across > 0 ? at - 1 : -1,
      across < count - 1 ? at + 1 : -1,
      at - count,
      at + count,
    ]) {
      if (reached[next] === 0 && distances[next]! >= level) {
        reached[next] = 1;
        waiting.push(next);
      }
    }
  }

  // The ring crosses each side of a square of the grid that has one end reached
  // and one not. A side is named by its first point, twice, and one more when it
  // runs down.
  const onward = new Map<number, number>();
  for (let at = 0; at < count * (count - 1); at += 1) {
    if (at % count === count - 1) continue;
    const corners = [at, at + 1, at + count + 1, at + count];
    const sides = [2 * at, 2 * at + 3, 2 * (at + count), 2 * at + 1];
    for (let i = 0; i < 4; i += 1) {
      if (reached[corners[i]!] === 1 || reached[corners[(i + 1) % 4]!] === 0) {
        continue;
      }
      // Round the corners that are reached, to the next that is not.
      let end = i + 1;
      while (reached[corners[(end + 1) % 4]!] === 1) end += 1;
      onward.set(sides[i]!, sides[end % 4]!);
    }
  }

  let path = '';
  for (const start of onward.keys()) {
    let letter = 'M';
    let side: number | undefined = start;
    while (side !== undefined && onward.has(side)) {
      const from = side >> 1;
      const down = side % 2;
      const [a, b] = [distances[from]!, distances[from + (down ? count : 1)]!];
      const share = (level - a) / (b - a);
      const x = ((from % count) - half + (down ? 0 : share)) * step;
      const y = (Math.floor(from / count) - half + (down ? share : 0)) * step;
      path += `${letter}${x.toFixed(2)} ${y.toFixed(2)}`;
      letter = 'L';
      const next = onward.get(side);
      onward.delete(side);
      side = next;
    }
    path += 'Z';
  }
  return path;
}

const roundPath = (radius: number) =>
  `M${-radius} 0A${radius} ${radius} 0 0 1 ${radius} 0A${radius} ${radius} 0 0 1 ${-radius} 0Z`;

/**
 * Writes the distances from an edge, which reaches `thick` to every side, to the
 * points of the grid that are not farther from it than `near`.
 */
function writeNear(
  distances: Float32Array,
  count: number,
  [x1, y1, x2, y2]: Segment,
  distance: number,
  thick: number,
): void {
  const near = distance + thick;
  const [dx, dy] = [x2 - x1, y2 - y1];
  const square = dx * dx + dy * dy || 1;
  const within = (share: number) => Math.min(1, Math.max(0, share));
  const last = Math.floor(Math.max(y1, y2) + near);
  for (let y = Math.ceil(Math.min(y1, y2) - near); y <= last; y += 1) {
    // Only along the part of the edge that is close to this row.
    const [a, b] =
      dy === 0
        ? [x1, x2]
        : [y - near, y + near].map((row) => x1 + dx * within((row - y1) / dy));
    const end = Math.floor(Math.max(a!, b!) + near);
    for (let x = Math.ceil(Math.min(a!, b!) - near); x <= end; x += 1) {
      const share = within(((x - x1) * dx + (y - y1) * dy) / square);
      const at = y * count + x;
      distances[at] = Math.min(
        distances[at]!,
        Math.hypot(x - x1 - share * dx, y - y1 - share * dy) - thick,
      );
    }
  }
}
