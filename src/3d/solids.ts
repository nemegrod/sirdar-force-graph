/*
 * The plates that pictures are in 3D, and the meshes of the application, as
 * triangles. Either has radius 1, beyond which a plate has only the width of its
 * lines, its middle at 0 and y upwards. A plate has thickness 1.
 */
import { isColour } from '../core/data/colour.js';
import type { Drawing, DrawnLine } from '../core/data/forms.js';
import {
  boundary,
  boxOf,
  flatten,
  inside,
  loopsOf,
  sweep,
} from '../core/data/plane.js';
import type { PlaneForm, Span } from '../core/data/plane.js';
import type { GraphMesh, MeshPart } from '../core/types.js';
import { outlineOf } from './outline.js';

/** Of the grid, for half the box: finer than a pixel at the largest zoom. */
const STEPS = 2_048;
/** The share of that half by which a curve may miss its pieces. */
const TOLERANCE = 1 / 500;
/** From one size to the next for which a line of so many px has its own plate. */
const SIZE_STEP = 1.5;
/**
 * Half the width of a line on a plate, in units of its radius. A thinner one
 * would fall through the grid, and a wider one would leave it no room for the
 * rest of the picture.
 */
const THINNEST = 1 / STEPS;
const WIDEST = 10;

/**
 * Of a part without a colour that can be used, and of a whole mesh without one on
 * a node without one. On black no light would show.
 */
const MESH_COLOUR = '#8a8883';

export interface Solid {
  readonly kind: 'tile' | 'mesh';
  /** Three corners for each triangle, counterclockwise from outside. */
  readonly positions: Float32Array;
  /** The same on all corners of a triangle, so that it is flat. */
  readonly normals: Float32Array;
  /**
   * For each corner the place of its colour: that of its fill or line, and on an
   * edge that of what lies at it. In a mesh that of its part.
   */
  readonly fills: Float32Array;
  /** Of the fills and lines in the order of painting, or of the parts of a mesh. */
  readonly colours: readonly string[];
  /** For each of them: the colour of the node goes before it. */
  readonly current: readonly boolean[];
  /** How far from the middle its farthest point is; 1 without lines. */
  readonly reach: number;
  /** For the rim: x, y and z of both ends of each edge that can be an outline. */
  readonly edges: Float32Array;
  /**
   * Round what is filled of a picture, holes included: x and y of both ends of
   * each piece. A mesh has none.
   */
  readonly border: Float32Array;
}

const made = new WeakMap<object, Map<number, Solid | null>>();

/**
 * What a form is drawn as on a node of a size, made once. All sizes have the same
 * one, but for a drawing with lines that are so many px wide: there sizes that
 * are close together share a plate, on which a line is at most a quarter wider or
 * thinner than it says. The plate of a drawing has no triangles if nothing is
 * filled. Null for a mesh that cannot be used.
 */
export function solidOf(form: Drawing, size: number): Solid;
export function solidOf(form: Drawing | GraphMesh, size: number): Solid | null;
export function solidOf(form: Drawing | GraphMesh, size: number): Solid | null {
  let solids = made.get(form);
  if (solids === undefined) made.set(form, (solids = new Map()));
  const isMesh = 'corners' in form;
  const step =
    !isMesh && form.forms.some(({ line }) => line?.fixed)
      ? Math.round(Math.log(size) / Math.log(SIZE_STEP))
      : 0;
  let solid = solids.get(step);
  if (solid === undefined) {
    solid = isMesh ? meshOf(form) : plateOf(form, SIZE_STEP ** step);
    solids.set(step, solid);
  }
  return solid;
}

/** In space, x, y and z. */
type Place = readonly [number, number, number];

/**
 * The mesh with the middle of the box round its corners at 0 and its farthest
 * corner at 1. What it is made of is what an application wrote. One without parts
 * is one part, which alone can take the colour of the node.
 */
function meshOf({ corners, triangles, color, parts }: GraphMesh): Solid | null {
  if (!areTriples(corners, Number.isFinite)) return null;
  const count = corners.length / 3;
  const isCorner = (value: number) =>
    Number.isInteger(value) && value >= 0 && value < count;
  // With both, which one was meant cannot be told.
  if ((triangles === undefined) === (parts === undefined)) return null;
  const given: unknown = parts === undefined ? [{ triangles, color }] : parts;
  if (!Array.isArray(given) || given.length === 0) return null;
  const pieces = given as readonly MeshPart[];
  for (const piece of pieces as readonly (MeshPart | null | undefined)[]) {
    if (!areTriples(piece?.triangles, isCorner)) return null;
  }

  // Made small first, so that no sum of large numbers is infinite.
  const largest = corners.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  if (largest === 0) return null;
  const middle = [0, 1, 2].map((axis) => {
    let [least, most] = [Infinity, -Infinity];
    for (let i = axis; i < corners.length; i += 3) {
      least = Math.min(least, corners[i]! / largest);
      most = Math.max(most, corners[i]! / largest);
    }
    return (least + most) / 2;
  });
  const centred = corners.map((x, i) => x / largest - middle[i % 3]!);
  let radius = 0;
  for (let i = 0; i < centred.length; i += 3) {
    const [x, y, z] = [centred[i]!, centred[i + 1]!, centred[i + 2]!];
    radius = Math.max(radius, Math.hypot(x, y, z));
  }
  if (radius === 0) return null;
  const place = (corner: number): Place => [
    centred[3 * corner]! / radius,
    centred[3 * corner + 1]! / radius,
    centred[3 * corner + 2]! / radius,
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const fills: number[] = [];
  const edges: number[] = [];
  /** Model files often write a corner once for each triangle at it. */
  const known = new Map<string, number>();
  const run = new Set<number>();
  const edge = (from: Place, to: Place) => {
    const [a, b] = [from, to].map((at) => {
      const key = at.join();
      const number = known.get(key) ?? known.size;
      known.set(key, number);
      return number;
    }) as [number, number];
    const key = Math.min(a, b) * count + Math.max(a, b);
    if (run.has(key)) return;
    run.add(key);
    edges.push(...from, ...to);
  };
  pieces.forEach(({ triangles }, number) => {
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [
        place(triangles[i]!),
        place(triangles[i + 1]!),
        place(triangles[i + 2]!),
      ];
      edge(a, b);
      edge(b, c);
      edge(c, a);
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const across = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const length = Math.hypot(...across);
      // Without area it faces nowhere.
      if (length === 0) continue;
      positions.push(...a, ...b, ...c);
      const normal = across.map((part) => part / length);
      normals.push(...normal, ...normal, ...normal);
      fills.push(number, number, number);
    }
  });
  const usable = pieces.map(({ color }: { readonly color?: unknown }) =>
    typeof color === 'string' && isColour(color) ? color : null,
  );
  return {
    kind: 'mesh',
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    fills: new Float32Array(fills),
    colours: usable.map((colour) => colour ?? MESH_COLOUR),
    current: usable.map((colour) => parts === undefined && colour === null),
    reach: 1,
    edges: new Float32Array(edges),
    border: new Float32Array(),
  };
}

/**
 * Whether this is an array of numbers of the kind, by threes. It ends at the first
 * that is none, and at a gap, since a length can be claimed without content.
 */
function areTriples(
  values: unknown,
  isKind: (value: number) => boolean,
): boolean {
  if (!Array.isArray(values)) return false;
  if (values.length === 0 || values.length % 3 !== 0) return false;
  for (const value of values as readonly unknown[]) {
    if (typeof value !== 'number' || !isKind(value)) return false;
  }
  return true;
}

/** In the plane, x and y. */
type Corner = readonly [number, number];

/**
 * No part of a face lies over another, so that nothing flickers: a form has no
 * triangles where another covers it. Neighbouring triangles share whole edges,
 * so that no gap shows between them.
 */
function plateOf({ forms, outer }: Drawing, size: number): Solid {
  // The ends of the curves are enough to say how fine their pieces must be.
  const { half } = boxOf(forms.flatMap(({ d }) => flatten(d, Infinity)));
  /** Each fill, and over it the line of the same form. */
  const layers: (PlaneForm & {
    readonly colour: string;
    readonly current: boolean;
  })[] = [];
  for (const { d, evenOdd, fill, current, line } of forms) {
    const loops = flatten(d, half * TOLERANCE);
    if (fill !== undefined) {
      layers.push({ loops, evenOdd, colour: fill, current: current === true });
    }
    if (line !== undefined) {
      layers.push({
        loops: areaOf(line, d, loops, size),
        evenOdd: false,
        colour: line.color,
        current: line.current === true,
      });
    }
  }
  const swept = sweep(layers, STEPS);
  const { lines, strips, origin, step } = swept;
  const positions: number[] = [];
  const normals: number[] = [];
  const fills: number[] = [];
  const border: number[] = [];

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
    border.push(...from, ...to);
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

  let contour = flatten(outer, Infinity);
  let reach = 1;
  if (forms.some(({ line }) => line !== undefined)) {
    // The one that is given runs along the middle of the lines.
    const within = inside(swept);
    const border = boundary(swept, (strip, span) => within[strip]![span]!);
    contour = loopsOf(border).map((loop) =>
      loop.map((value, i) => origin[i % 2 === 0 ? 0 : 1] + value * step),
    );
    for (const loop of contour) {
      for (let i = 0; i < loop.length; i += 2) {
        reach = Math.max(reach, Math.hypot(loop[i]!, loop[i + 1]!));
      }
    }
  }

  return {
    kind: 'tile',
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    fills: new Float32Array(fills),
    colours: layers.map(({ colour }) => colour),
    current: layers.map(({ current }) => current),
    reach,
    edges: new Float32Array(edgesOf(contour)),
    border: new Float32Array(border),
  };
}

/** What a line covers on a node of a size. Its dashes are closed. */
function areaOf(
  { width, fixed, join, cap }: DrawnLine,
  d: string,
  loops: readonly (readonly number[])[],
  size: number,
): number[][] {
  const half = (fixed ? width / size : width) / 2;
  // Each subpath is one of the loops.
  const closed = d.split(/(?=M)/).map((subpath) => subpath.includes('Z'));
  const within = Math.min(WIDEST, Math.max(THINNEST, half));
  return outlineOf(loops, closed, within, join, cap);
}

/** The outer contour in front and behind, and across the plate at each point. */
function edgesOf(contour: readonly (readonly number[])[]): number[] {
  return contour.flatMap((loop) => {
    const edges: number[] = [];
    let [fromX, fromY] = [loop.at(-2)!, -loop.at(-1)!];
    for (let i = 0; i < loop.length; i += 2) {
      const [x, y] = [loop[i]!, -loop[i + 1]!];
      edges.push(fromX, fromY, 0.5, x, y, 0.5);
      edges.push(fromX, fromY, -0.5, x, y, -0.5);
      edges.push(x, y, 0.5, x, y, -0.5);
      [fromX, fromY] = [x, y];
    }
    return edges;
  });
}

/**
 * Where a line that comes along the unit vector `u` toward the middle of a plate
 * of radius 1 ends, as a distance from the middle: on a face, on the edge of a
 * hole or notch, or, when nothing filled is in its way, at 1. `half` is half the
 * thickness.
 */
export function solidReach(
  { border }: Solid,
  half: number,
  u: { readonly x: number; readonly y: number; readonly z: number },
): number {
  const flat = Math.hypot(u.x, u.y);
  const [dx, dy] = flat > 0 ? [u.x / flat, u.y / flat] : [1, 0];
  // Here it comes between the two faces, and in the plane so far out.
  const enters = half / Math.abs(u.z);
  const from = enters === Infinity ? Infinity : enters * flat;
  let filled = false;
  let next = 0;
  for (let i = 0; i < border.length; i += 4) {
    const [x1, y1] = [border[i]!, border[i + 1]!];
    const [x2, y2] = [border[i + 2]!, border[i + 3]!];
    const [a, b] = [dx * y1 - dy * x1, dx * y2 - dy * x2];
    // An end that lies on the line belongs to one side, so that it counts once.
    if (a > 0 === b > 0) continue;
    const share = a / (a - b);
    const at = dx * (x1 + (x2 - x1) * share) + dy * (y1 + (y2 - y1) * share);
    // Outside nothing is filled, and each crossing on the way in changes that.
    if (at > from) filled = !filled;
    else next = Math.max(next, at);
  }
  if (filled) return enters;
  return next > 0 ? next / flat : 1;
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
