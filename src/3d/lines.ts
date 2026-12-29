/*
 * Lines as strips of triangles, computed for each picture in px of the screen,
 * so that widths are constant and nearer bodies cover them; pure.
 */
import { CubicBezierCurve3, QuadraticBezierCurve3, Vector3 } from 'three';
import { bendOffset, loopOf } from '../core/stage/geometry.js';
import type { Bend } from '../core/stage/geometry.js';
import { solidReach } from './solids.js';
import type { Solid } from './solids.js';
import { eye, nearLimit, project, screenAxes } from './viewpoint.js';
import type { Frame, Projected, Viewpoint } from './viewpoint.js';

/** Red, green and blue from 0 to 1, as written to the screen. */
export type Rgb = readonly [number, number, number];

/**
 * A colour mixed into the background: paler and still solid. `strength` is what
 * is left of it, from 0 to 1.
 */
export function dimColour(colour: Rgb, background: Rgb, strength: number): Rgb {
  const mix = (at: 0 | 1 | 2) =>
    background[at] + (colour[at] - background[at]) * strength;
  return [mix(0), mix(1), mix(2)];
}

export interface Strip {
  readonly points: readonly Projected[];
  /** In px. */
  readonly width: number;
  readonly dash: readonly [number, number] | null;
  readonly colour: Rgb;
}

/** How long the cone of a filled head is, in space. */
export const CONE_LENGTH = 7;
/** The open head: back from the tip and to each side. */
const HEAD_LENGTH = 6;
const HEAD_HALF_WIDTH = 3;
/** The pieces of a curve and of a loop. */
const CURVE_PIECES = 16;
const LOOP_PIECES = 24;
/** A cross product shorter than this share of its factors has no direction. */
const NO_DIRECTION = 1e-12;

/** A shown node at the end of a line, drawn or left out. */
export interface LineEnd {
  readonly at: Vector3;
  /** Half the width: the radius of a sphere, half the side of a cube. */
  readonly radius: number;
  readonly square: boolean;
  /** What is drawn in place of a sphere or cube, as large as `radius` says. */
  readonly solid: Solid | null;
  /** Half its thickness, in units of the radius. */
  readonly half: number;
  /** The radius of the sphere that holds the node. */
  readonly body: number;
}

export interface LineInput {
  readonly source: LineEnd;
  /** The same node as the source for a loop. */
  readonly target: LineEnd;
  readonly loop: boolean;
  readonly bend: Bend;
  /** An open head. */
  readonly open: boolean;
}

export interface LinkLine {
  /** The line up to its head; empty when nothing of it is drawn. */
  readonly points: readonly Projected[];
  /** A filled head; `direction` is the unit vector it points in. */
  readonly cone: {
    readonly tip: Vector3;
    readonly direction: Vector3;
  } | null;
  /** An open head: two strokes, each from its outer end to the tip. */
  readonly open: readonly (readonly [Projected, Projected])[];
  /** Where the name stands; null nearer than the near limit. */
  readonly name: Projected | null;
}

/** From the middle of a node to its surface, in the direction of a unit `u`. */
function surfaceDistance(
  { radius, square, solid, half }: LineEnd,
  u: Vector3,
): number {
  if (solid !== null) return radius * solidReach(solid, half, u);
  return square
    ? radius / Math.max(Math.abs(u.x), Math.abs(u.y), Math.abs(u.z))
    : radius;
}

/** The direction of `a × b`, or null when the two have none between them. */
function normalOf(a: Vector3, b: Vector3): Vector3 | null {
  const cross = new Vector3().crossVectors(a, b);
  return cross.lengthSq() > NO_DIRECTION * a.lengthSq() * b.lengthSq()
    ? cross.normalize()
    : null;
}

/** The course of a line in space, before the near limit. */
interface Course {
  /** The line up to its head. */
  readonly spine: readonly Vector3[];
  /** From the middle of the target to where the head touches it, a unit. */
  readonly ray: Vector3;
  readonly tip: Vector3;
  readonly name: Vector3;
}

/**
 * Every line comes to its target along one ray from the target's middle. It
 * ends where that ray leaves the surface, or for a filled head one cone length
 * farther out, so that the last piece runs straight into the head.
 */
function arrival(
  target: LineEnd,
  from: Vector3,
  open: boolean,
): { ray: Vector3; tip: Vector3; end: Vector3 } {
  const ray = from.clone().sub(target.at).normalize();
  const tip = target.at
    .clone()
    .addScaledVector(ray, surfaceDistance(target, ray));
  const end = open ? tip : tip.clone().addScaledVector(ray, CONE_LENGTH);
  return { ray, tip, end };
}

/**
 * Where a line begins: at the middle of its source, which covers it, but on the
 * surface of a plate, where it would show through a hole. Two nodes that are so
 * near that nothing is between their surfaces keep a line from the middle.
 */
function departure(
  source: LineEnd,
  toward: Vector3,
  target: LineEnd,
  tip: Vector3,
): Vector3 {
  if (source.solid === null) return source.at;
  const ray = toward.clone().sub(source.at).normalize();
  const out = surfaceDistance(source, ray);
  return out + tip.distanceTo(target.at) < source.at.distanceTo(target.at)
    ? source.at.clone().addScaledVector(ray, out)
    : source.at;
}

/** A straight line, or a curve when other links join the same two nodes. */
function between(
  { source, target, bend, open }: LineInput,
  view: Viewpoint,
  frame: Frame,
): Course {
  const middle = source.at.clone().add(target.at).multiplyScalar(0.5);
  if (bend.count === 1) {
    const { ray, tip, end } = arrival(target, source.at, open);
    const start = departure(source, target.at, target, tip);
    return { spine: [start, end], ray, tip, name: middle };
  }
  // Seen from the front this is the side of 2D. A link that points at the
  // viewer has none; then it is the right of the screen, mirrored with the
  // direction of the link so that opposite links stay apart.
  const side =
    normalOf(target.at.clone().sub(source.at), eye(view, frame).sub(middle)) ??
    screenAxes(view).right.multiplyScalar(bend.flipped ? -1 : 1);
  const offset = bendOffset(bend);
  const control = middle.clone().addScaledVector(side, offset);
  const toward = control.distanceToSquared(target.at) > 0 ? control : source.at;
  const { ray, tip, end } = arrival(target, toward, open);
  const away = control.distanceToSquared(source.at) > 0 ? control : target.at;
  const start = departure(source, away, target, tip);
  const curve = new QuadraticBezierCurve3(start, control, end);
  return {
    spine: curve.getPoints(CURVE_PIECES),
    ray,
    tip,
    name: middle.clone().addScaledVector(side, offset / 2),
  };
}

/** A loop, in the plane through the node's middle that faces the viewer. */
function around({ target, bend, open }: LineInput, view: Viewpoint): Course {
  const { right, up } = screenAxes(view);
  /** A point of the loop's plane, y down as in 2D. */
  const place = (x: number, y: number) =>
    target.at.clone().addScaledVector(right, x).addScaledVector(up, -y);
  const { far } = loopOf(() => target.radius, bend.index, bend.count);
  const loop = loopOf(
    (angle) => {
      const [x, y] = [Math.sin(angle), -Math.cos(angle)];
      // The far end of the loop is reckoned from the sphere round a plate, not
      // from a notch that may lie in that direction.
      const outmost =
        x * far.x + y * far.y > (1 - 1e-9) * Math.hypot(far.x, far.y);
      return target.solid !== null && outmost
        ? target.radius
        : surfaceDistance(target, place(x, y).sub(target.at));
    },
    bend.index,
    bend.count,
  );
  const [first, second] = loop.controls.map(({ x, y }) => place(x, y));
  const { ray, tip, end } = arrival(target, second!, open);
  const curve = new CubicBezierCurve3(
    place(loop.start.x, loop.start.y),
    first!,
    second!,
    end,
  );
  return {
    spine: curve.getPoints(LOOP_PIECES),
    ray,
    tip,
    name: place(loop.far.x, loop.far.y),
  };
}

/**
 * The line in px, without the parts nearer than the near limit. Where only a
 * middle part is nearer, the two cuts are joined by a straight piece.
 */
function clipped(
  spine: readonly Vector3[],
  view: Viewpoint,
  frame: Frame,
): Projected[] {
  const near = nearLimit(frame);
  const projected = spine.map((point) => project(point, view, frame));
  const points: Projected[] = [];
  projected.forEach((a, index) => {
    if (a.depth >= near) points.push(a);
    const b = projected[index + 1];
    if (b === undefined || a.depth < near === b.depth < near) return;
    // Depth runs evenly along a piece in the world, not on the screen.
    const share = (a.depth - near) / (a.depth - b.depth);
    const cut = spine[index]!.clone().lerp(spine[index + 1]!, share);
    points.push(project(cut, view, frame));
  });
  return points;
}

/** The two strokes of an open head, which faces the viewer. */
function openHead(
  tip: Vector3,
  ray: Vector3,
  view: Viewpoint,
  frame: Frame,
): (readonly [Projected, Projected])[] {
  const across =
    normalOf(ray.clone().negate(), eye(view, frame).sub(tip)) ??
    screenAxes(view).right;
  const back = tip.clone().addScaledVector(ray, HEAD_LENGTH);
  const at = project(tip, view, frame);
  return [-HEAD_HALF_WIDTH, HEAD_HALF_WIDTH].map((side) => {
    const outer = back.clone().addScaledVector(across, side);
    return [project(outer, view, frame), at] as const;
  });
}

/**
 * One link as it is drawn: its line, its head on the surface of the target and
 * the place of its name. A target beyond the near limit has no head.
 */
export function linkLine(
  link: LineInput,
  view: Viewpoint,
  frame: Frame,
): LinkLine {
  const { source, target, loop, open } = link;
  // Two nodes at one place have nothing between them.
  if (!loop && source.at.equals(target.at)) {
    return { points: [], cone: null, open: [], name: null };
  }
  const course = loop ? around(link, view) : between(link, view, frame);
  const near = nearLimit(frame);
  const headed = project(target.at, view, frame).depth - target.body >= near;
  const name = project(course.name, view, frame);
  return {
    points: clipped(course.spine, view, frame),
    cone:
      headed && !open
        ? { tip: course.tip, direction: course.ray.clone().negate() }
        : null,
    open: headed && open ? openHead(course.tip, course.ray, view, frame) : [],
    name: name.depth >= near ? name : null,
  };
}

/** The point at a share of a piece on screen. */
function along(a: Projected, b: Projected, share: number) {
  return {
    x: a.x + (b.x - a.x) * share,
    y: a.y + (b.y - a.y) * share,
    // On screen depth does not run evenly; its reciprocal does.
    depth: 1 / ((1 - share) / a.depth + share / b.depth),
  };
}

/**
 * Two triangles for each piece of each strip, or for each dash on it; the
 * dashes are measured in px from the first point on, over the joints. A
 * position is x and y in clip space and the depth along the view; a colour
 * belongs to each corner.
 */
export function stripTriangles(
  strips: readonly Strip[],
  { width, height }: Frame,
): { positions: Float32Array; colours: Float32Array } {
  const positions: number[] = [];
  const colours: number[] = [];
  for (const strip of strips) {
    /** The length of the line before the piece, in px. */
    let travelled = 0;
    for (let index = 1; index < strip.points.length; index += 1) {
      const from = strip.points[index - 1]!;
      const to = strip.points[index]!;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      // Seen end on, a piece has no direction and nothing to draw.
      if (length === 0) continue;
      const nx = (-(to.y - from.y) / length) * (strip.width / 2);
      const ny = ((to.x - from.x) / length) * (strip.width / 2);
      const quad = (a: typeof from | ReturnType<typeof along>, b: typeof a) => {
        for (const [point, side] of [
          [a, 1],
          [a, -1],
          [b, 1],
          [b, 1],
          [a, -1],
          [b, -1],
        ] as const) {
          positions.push(
            ((point.x + side * nx) / width) * 2 - 1,
            1 - ((point.y + side * ny) / height) * 2,
            point.depth,
          );
          colours.push(...strip.colour);
        }
      };
      if (strip.dash === null) {
        quad(from, to);
      } else {
        const [on, off] = strip.dash;
        const period = on + off;
        for (
          let start = -(travelled % period);
          start < length;
          start += period
        ) {
          const first = Math.max(0, start);
          const last = Math.min(length, start + on);
          if (last > first) {
            quad(
              along(from, to, first / length),
              along(from, to, last / length),
            );
          }
        }
      }
      travelled += length;
    }
  }
  return {
    positions: new Float32Array(positions),
    colours: new Float32Array(colours),
  };
}
