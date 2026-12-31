/*
 * Turning, panning, zooming, projection and fit of the 3D graph; pure. World
 * coordinates: x to the right, y up, z toward the viewer of the front view.
 */
import { Quaternion, Vector3 } from 'three';
import type { Point } from '../core/view/types.js';
import type { ResolvedSettings } from '../core/types.js';
import type { Region } from '../core/stage/camera.js';
import { LABEL_GAP } from '../core/stage/marks.js';

/** The range of the zoom; 1 is 100 %. */
type Zoom = ResolvedSettings['zoom'];

/** The vertical angle of the perspective, in degrees. */
export const FIELD_ANGLE = 40;
/** A length at the near limit looks this many times as large as at 100 %. */
const NEAR_MAGNIFICATION = 8;
/** How far one px of a drag turns, in radians. */
const TURN_PER_PX = (0.4 * Math.PI) / 180;
/** Around a fitted node, in px. */
const FIT_MARGIN = 16;
/** How far a loop reaches beyond its node, in units, and the room past it. */
const LOOP_REACH = 28;
const LOOP_MARGIN = 8;
/** Steps of halving in the search for the fit scale. */
const FIT_STEPS = 20;

export interface Viewpoint {
  /** The turning centre. */
  readonly centre: Vector3;
  /** The rotation of the viewer; the identity is the front view. */
  readonly turn: Quaternion;
  /** The zoom: px per unit at the depth of the turning centre. */
  readonly k: number;
}

export interface Frame {
  readonly width: number;
  readonly height: number;
  /** The middle of the free region, where the turning centre is drawn. */
  readonly middle: Point;
}

export interface Projected {
  /** In px of the stage. */
  readonly x: number;
  readonly y: number;
  /** The distance along the view. */
  readonly depth: number;
  /** Px per unit at that depth; without meaning behind the viewer. */
  readonly scale: number;
}

/** A node as the fit sees it. */
export interface FitNode {
  readonly at: Vector3;
  /** The radius of the sphere that holds the node. */
  readonly body: number;
  /** The width of its label in px. */
  readonly labelWidth: number;
  /** Its height in px. */
  readonly labelHeight: number;
  readonly loops: boolean;
}

export function frontView(): Viewpoint {
  return { centre: new Vector3(), turn: new Quaternion(), k: 1 };
}

/** The focal length in px: a length at this distance has one px per unit. */
export function focal(frame: Frame): number {
  return frame.height / 2 / Math.tan((FIELD_ANGLE / 2) * (Math.PI / 180));
}

/** The distance from the viewer before which nothing is drawn. */
export function nearLimit(frame: Frame): number {
  return focal(frame) / NEAR_MAGNIFICATION;
}

/** Where the viewer stands. */
export function eye({ centre, turn, k }: Viewpoint, frame: Frame): Vector3 {
  return new Vector3(0, 0, focal(frame) / k).applyQuaternion(turn).add(centre);
}

/** A point of the world along the axes of the viewer, from the centre. */
function inViewAxes(at: Vector3, { centre, turn }: Viewpoint): Vector3 {
  return at.clone().sub(centre).applyQuaternion(turn.clone().invert());
}

export function project(at: Vector3, view: Viewpoint, frame: Frame): Projected {
  const local = inViewAxes(at, view);
  const distance = focal(frame) / view.k;
  const depth = distance - local.z;
  const scale = focal(frame) / depth;
  return {
    x: frame.middle.x + local.x * scale,
    y: frame.middle.y - local.y * scale,
    depth,
    scale,
  };
}

/**
 * Turns about the axes of the screen, so that the near side follows the pointer
 * in every position and no gesture rolls the picture.
 */
export function turnBy(view: Viewpoint, dx: number, dy: number): Viewpoint {
  const sideways = new Quaternion().setFromAxisAngle(
    new Vector3(0, 1, 0),
    -TURN_PER_PX * dx,
  );
  const upright = new Quaternion().setFromAxisAngle(
    new Vector3(1, 0, 0),
    -TURN_PER_PX * dy,
  );
  const turn = view.turn.clone().multiply(sideways).multiply(upright);
  return { ...view, turn: turn.normalize() };
}

/** The axes of the screen, in the world. */
export function screenAxes({ turn }: Viewpoint): {
  right: Vector3;
  up: Vector3;
} {
  return {
    right: new Vector3(1, 0, 0).applyQuaternion(turn),
    up: new Vector3(0, 1, 0).applyQuaternion(turn),
  };
}

/** The graph follows a movement of `dx`, `dy` px on screen. */
export function panBy(view: Viewpoint, dx: number, dy: number): Viewpoint {
  const { right, up } = screenAxes(view);
  const centre = view.centre
    .clone()
    .addScaledVector(right, -dx / view.k)
    .addScaledVector(up, dy / view.k);
  return { ...view, centre };
}

/**
 * A place moved in the plane through it that faces the viewer, so that it is
 * drawn `dx`, `dy` px farther on the screen at the same depth. For a place
 * before the viewer.
 */
export function moveInPlane(
  at: Vector3,
  dx: number,
  dy: number,
  view: Viewpoint,
  frame: Frame,
): Vector3 {
  const { right, up } = screenAxes(view);
  const { scale } = project(at, view, frame);
  return at
    .clone()
    .addScaledVector(right, dx / scale)
    .addScaledVector(up, -dy / scale);
}

/**
 * The zoom `k`, within its range, with the point at the turning depth that is
 * under `at` staying there. At a limit the same viewpoint.
 */
export function zoomTo(
  view: Viewpoint,
  k: number,
  at: Point,
  frame: Frame,
  { min, max }: Zoom,
): Viewpoint {
  const next = Math.min(max, Math.max(min, k));
  if (next === view.k) return view;
  const { right, up } = screenAxes(view);
  const shift = 1 / view.k - 1 / next;
  const centre = view.centre
    .clone()
    .addScaledVector(right, (at.x - frame.middle.x) * shift)
    .addScaledVector(up, -(at.y - frame.middle.y) * shift);
  return { ...view, centre, k: next };
}

/** The middle of the box around the nodes along the axes of the viewer. */
function middleOf(view: Viewpoint, nodes: readonly FitNode[]): Vector3 {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const { at } of nodes) {
    const local = inViewAxes(at, view);
    low.min(local);
    high.max(local);
  }
  return low
    .add(high)
    .multiplyScalar(0.5)
    .applyQuaternion(view.turn)
    .add(view.centre);
}

/** The middle of the shown graph to the middle of the free region. */
export function centreView(
  view: Viewpoint,
  nodes: readonly FitNode[],
): Viewpoint {
  if (nodes.length === 0) return view;
  return { ...view, centre: middleOf(view, nodes) };
}

/** True when the node with its label and loops lies in the region. */
function lies(
  { at, body, labelWidth, labelHeight, loops }: FitNode,
  view: Viewpoint,
  frame: Frame,
  { width, height, middle }: Region,
): boolean {
  const { x, y, depth, scale } = project(at, view, frame);
  if (depth - body < nearLimit(frame)) return false;
  const around = body * scale;
  const loop = loops ? LOOP_REACH * scale + LOOP_MARGIN : 0;
  const top = Math.max(around + FIT_MARGIN, around + loop);
  const side = Math.max(top, labelWidth / 2);
  const bottom = Math.max(top, around + LABEL_GAP + labelHeight);
  return (
    x - side >= middle.x - width / 2 &&
    x + side <= middle.x + width / 2 &&
    y - top >= middle.y - height / 2 &&
    y + bottom <= middle.y + height / 2
  );
}

/**
 * The viewpoint in the same direction that shows all nodes in the free region,
 * as large as the range of a fit allows. No node: the same viewpoint.
 */
export function fitView(
  view: Viewpoint,
  nodes: readonly FitNode[],
  frame: Frame,
  region: Region,
  { min, maxFit }: Zoom,
): Viewpoint {
  if (nodes.length === 0) return view;
  const centred = centreView(view, nodes);
  const fits = (k: number) =>
    nodes.every((node) => lies(node, { ...centred, k }, frame, region));
  if (fits(maxFit)) return { ...centred, k: maxFit };
  let low = min;
  let high = maxFit;
  if (!fits(low)) return { ...centred, k: low };
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const half = (low + high) / 2;
    if (fits(half)) low = half;
    else high = half;
  }
  return { ...centred, k: low };
}
