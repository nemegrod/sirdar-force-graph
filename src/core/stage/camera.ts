import type { Insets, ResolvedSettings } from '../types.js';
import type { Point } from '../view/types.js';
import type { Extent } from './geometry.js';

/** A point `p` of the graph is drawn at `(x + k * p.x, y + k * p.y)`. */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The range of the zoom; 1 is 100 %. */
type Zoom = ResolvedSettings['zoom'];

/** The factor of one press of a zoom button. */
export const ZOOM_STEP = 1.25;
/** The least room between a node the keys are on and the edge of the stage. */
export const FOCUS_MARGIN = 48;
/** The least room at the sides and below, and that under what covers the top. */
const SIDE_MARGIN = 24;
const BOTTOM_MARGIN = 24;
const TOP_MARGIN = 12;

/** A node as the camera sees it: its middle and the box it takes. */
export interface Boxed extends Point {
  readonly extent: Extent;
}

interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The box around all nodes, or null when there is none. */
function boundsOf(nodes: Iterable<Boxed>): Bounds | null {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, y, extent } of nodes) {
    left = Math.min(left, x - extent.left);
    right = Math.max(right, x + extent.right);
    top = Math.min(top, y - extent.top);
    bottom = Math.max(bottom, y + extent.bottom);
  }
  return left > right ? null : { left, right, top, bottom };
}

/** A part of the stage in px, by its size and its middle. */
export interface Region {
  readonly width: number;
  readonly height: number;
  readonly middle: Point;
}

/**
 * The part of the stage that is left free by the application's panels, the
 * insets, and by the parts over the graph, which reserve strips inside those.
 */
export function freeRegion(
  size: Size,
  insets: Insets,
  reserved: Insets,
): Region {
  const left = insets.left + reserved.left + SIDE_MARGIN;
  const right = insets.right + reserved.right + SIDE_MARGIN;
  const top = insets.top + reserved.top + TOP_MARGIN;
  const bottom = insets.bottom + Math.max(reserved.bottom, BOTTOM_MARGIN);
  const width = Math.max(1, size.width - left - right);
  const height = Math.max(1, size.height - top - bottom);
  return {
    width,
    height,
    middle: { x: left + width / 2, y: top + height / 2 },
  };
}

/** The camera at scale `k` with the middle of the box in the given place. */
function placeMiddle(box: Bounds, at: Point, k: number): Camera {
  return {
    x: at.x - (k * (box.left + box.right)) / 2,
    y: at.y - (k * (box.top + box.bottom)) / 2,
    k,
  };
}

/**
 * The camera that shows all nodes in the free part of the stage, or null when
 * there is no node.
 */
export function fitCamera(
  nodes: Iterable<Boxed>,
  { width, height, middle }: Region,
  { min, maxFit }: Zoom,
): Camera | null {
  const box = boundsOf(nodes);
  if (box === null) return null;

  const fitting = Math.min(
    width / (box.right - box.left),
    height / (box.bottom - box.top),
  );
  const k = Math.min(maxFit, Math.max(min, fitting));
  return placeMiddle(box, middle, k);
}

/**
 * The camera with the middle of the nodes in the middle of the free part of the
 * stage at the same scale, or null when there is no node.
 */
export function centreCamera(
  camera: Camera,
  nodes: Iterable<Boxed>,
  { middle }: Region,
): Camera | null {
  const box = boundsOf(nodes);
  if (box === null) return null;
  return placeMiddle(box, middle, camera.k);
}

/** The camera with the point in the middle of the stage at the same scale. */
export function pointCamera(camera: Camera, point: Point, size: Size): Camera {
  return {
    x: size.width / 2 - camera.k * point.x,
    y: size.height / 2 - camera.k * point.y,
    k: camera.k,
  };
}

/**
 * The camera scaled by a factor, within the range, around the middle of the
 * stage.
 */
export function zoomCamera(
  camera: Camera,
  factor: number,
  size: Size,
  zoom: Zoom,
): Camera {
  const middle = { x: size.width / 2, y: size.height / 2 };
  return pinchCamera(camera, middle, middle, factor, zoom);
}

/**
 * The camera scaled by a factor, within the range, and moved so that the point
 * of the graph at the first place on the stage comes to the second.
 */
export function pinchCamera(
  camera: Camera,
  from: Point,
  to: Point,
  factor: number,
  { min, max }: Zoom,
): Camera {
  const k = Math.min(max, Math.max(min, camera.k * factor));
  const ratio = k / camera.k;
  return {
    x: to.x - (from.x - camera.x) * ratio,
    y: to.y - (from.y - camera.y) * ratio,
    k,
  };
}

/** Keeps the graph point in the middle of the stage in the middle. */
export function resizeCamera(camera: Camera, from: Size, to: Size): Camera {
  return {
    x: camera.x + (to.width - from.width) / 2,
    y: camera.y + (to.height - from.height) / 2,
    k: camera.k,
  };
}

/**
 * The camera panned by the least amount that brings the point at least `margin`
 * inside the stage; the same camera when it is there already.
 */
export function revealCamera(
  camera: Camera,
  point: Point,
  size: Size,
  margin: number,
): Camera {
  const shift = (at: number, length: number) =>
    Math.max(margin - at, Math.min(0, length - margin - at));
  const dx = shift(camera.x + camera.k * point.x, size.width);
  const dy = shift(camera.y + camera.k * point.y, size.height);
  return dx === 0 && dy === 0
    ? camera
    : { x: camera.x + dx, y: camera.y + dy, k: camera.k };
}
