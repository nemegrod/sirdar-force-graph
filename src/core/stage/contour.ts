import type { Drawing } from '../data/forms.js';

/** From x and y to x and y, in the unit of the drawing. */
type Edge = readonly [number, number, number, number];

const edgesByDrawing = new WeakMap<Drawing, readonly Edge[]>();
const ringsByDrawing = new WeakMap<Drawing, Map<string, string>>();

/** The edges of the outer contour, read once for each drawing. */
function edgesOf(drawing: Drawing): readonly Edge[] {
  let edges = edgesByDrawing.get(drawing);
  if (edges === undefined) {
    edges = drawing.outer.split('Z').flatMap((loop) => {
      const numbers = (loop.match(/-?[\d.]+/g) ?? []).map(Number);
      return numbers.flatMap((x, i): Edge[] => {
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
 * How far from the middle of a picture a line that comes in from a direction
 * first meets a form, in the unit of the drawing; 1 when it meets none.
 */
export function reach(drawing: Drawing, dx: number, dy: number): number {
  let farthest = 0;
  for (const [x1, y1, x2, y2] of edgesOf(drawing)) {
    // On which side of the ray the two ends lie, and how far.
    const first = dx * y1 - dy * x1;
    const second = dx * y2 - dy * x2;
    if (first < 0 === second < 0) continue;
    const share = first / (first - second);
    const x = x1 + (x2 - x1) * share;
    const y = y1 + (y2 - y1) * share;
    farthest = Math.max(farthest, (x * dx + y * dy) / Math.hypot(dx, dy));
  }
  return farthest || 1;
}

/**
 * The path in px of a ring at an even distance from the outer contour. Notches
 * that it cannot enter are bridged, and rings that would cross are one.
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
    ring = makeRing(edgesOf(drawing), size, distance);
    rings.set(key, ring);
  }
  return ring;
}

function makeRing(
  edges: readonly Edge[],
  size: number,
  distance: number,
): string {
  const step = Math.max(distance / 8, size / 256);
  /** Beyond this from the contour no distance is needed. */
  const near = distance + 2 * step;
  // Points of a grid; all at its rim are farther away than the ring.
  const half = Math.ceil((size + near) / step);
  const count = 2 * half + 1;
  const distances = new Float32Array(count * count).fill(Infinity);
  for (const edge of edges) {
    const [x1, y1, x2, y2] = edge.map((value) => (value * size) / step + half);
    writeNear(distances, count, [x1!, y1!, x2!, y2!], near / step);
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

/** Writes the distances from an edge to the points of the grid close to it. */
function writeNear(
  distances: Float32Array,
  count: number,
  [x1, y1, x2, y2]: Edge,
  near: number,
): void {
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
        Math.hypot(x - x1 - share * dx, y - y1 - share * dy),
      );
    }
  }
}
