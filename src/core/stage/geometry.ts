import type { Drawing } from '../data/forms.js';
import type { Point } from '../view/types.js';
import { cutLabel } from '../cut-label.js';
import { overhang, reach } from './contour.js';

/** The radius of the disc that holds the whole shape and the room round it. */
export function nodeReach(
  radius: number,
  square: boolean,
  aroundNode: number,
): number {
  return aroundNode + radius * (square ? Math.SQRT2 : 1);
}

/** Distance between the control points of neighbouring parallel links. */
const BEND_STEP = 48;

/** The form of a node, round its middle. */
export interface NodeForm {
  readonly radius: number;
  readonly square: boolean;
  /** In place of a circle with the radius. */
  readonly picture: Drawing | null;
}

export interface NodeOutline extends Point, NodeForm {}

export interface Bend {
  readonly index: number;
  readonly count: number;
  readonly flipped: boolean;
}

/** The point on the border of a node in the direction of another point. */
function borderPoint(node: NodeOutline, toward: Point): Point {
  const dx = toward.x - node.x;
  const dy = toward.y - node.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: node.x, y: node.y };
  let distance = node.radius;
  if (node.picture !== null) distance = reach(node.picture, distance, dx, dy);
  else if (node.square)
    distance *= length / Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: node.x + (dx / length) * distance,
    y: node.y + (dy / length) * distance,
  };
}

/**
 * Where a link begins that arrives at `end`: in the middle of a circle or
 * square, which covers it, and at the border of a picture, which has holes. When
 * the two nodes lie over each other there is no line between the borders.
 */
function startPoint(
  source: NodeOutline,
  target: NodeOutline,
  toward: Point,
  end: Point,
): Point {
  if (source.picture === null) return source;
  const start = borderPoint(source, toward);
  const between = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  return between(source, start) + between(target, end) < between(source, target)
    ? start
    : source;
}

/**
 * How far the control point of a link lies from the line between the nodes.
 * Links in both directions measure their offset from the same side.
 */
export function bendOffset({ index, count, flipped }: Bend): number {
  return (index - (count - 1) / 2) * BEND_STEP * (flipped ? -1 : 1);
}

/**
 * The path of a link between two different nodes: straight when it is the only
 * one between them, else curved. It ends at the border of the target, and begins
 * at that of a picture.
 */
export function linkPath(
  source: NodeOutline,
  target: NodeOutline,
  bend: Bend,
): string {
  if (bend.count === 1) {
    const end = borderPoint(target, source);
    const start = startPoint(source, target, target, end);
    return `M${start.x},${start.y}L${end.x},${end.y}`;
  }
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy) || 1;
  const offset = bendOffset(bend);
  const control = {
    x: (source.x + target.x) / 2 - (dy / length) * offset,
    y: (source.y + target.y) / 2 + (dx / length) * offset,
  };
  const end = borderPoint(target, control);
  const start = startPoint(source, target, control, end);
  return `M${start.x},${start.y}Q${control.x},${control.y} ${end.x},${end.y}`;
}

/** Where the label of a link stands, and by how many degrees it is turned. */
export interface LabelPlace extends Point {
  readonly angle: number;
}

/**
 * The middle of a link between two different nodes. The label lies along the
 * link and is never upside down. A curve is halfway to its control point there,
 * and runs parallel to the line between the nodes.
 */
export function linkLabelPlace(
  source: Point,
  target: Point,
  bend: Bend,
): LabelPlace {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy) || 1;
  const offset = bendOffset(bend) / 2;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  else if (angle <= -90) angle += 180;
  return {
    x: (source.x + target.x) / 2 - (dy / length) * offset,
    y: (source.y + target.y) / 2 + (dx / length) * offset,
    angle,
  };
}

/** How far the far end of a loop lies outside the outline. */
const LOOP_REACH = 28;
/** The upper three quarters round a node, which its loops share, in degrees. */
const LOOP_ARC = 270;
/** Where the arc begins, clockwise from the top. */
const LOOP_START = -LOOP_ARC / 2;
/** Half the angle of a loop's wedge: at most this, or this share of the arc. */
const LOOP_HALF_ANGLE = 30;
const LOOP_HALF_ARC = 108;

export interface Loop {
  readonly start: Point;
  readonly controls: readonly [Point, Point];
  readonly end: Point;
  /** Halfway along the curve. */
  readonly far: Point;
}

/**
 * How far the outline of a node is from its middle in a direction, the angle
 * in radians clockwise from the top.
 */
type Outline = (angle: number) => number;

/** How far the lines of a picture go beyond the circle with its radius. */
const beyondRadius = ({ picture, radius }: NodeForm) =>
  picture === null ? 0 : overhang(picture, radius);

/** A loop of a circle, an upright square or a picture. */
function flatLoop(node: NodeForm, index: number, count: number): Loop {
  const { radius, square, picture } = node;
  if (picture !== null) {
    const outline = (angle: number) =>
      reach(picture, radius, Math.sin(angle), -Math.cos(angle));
    return loopOf(outline, index, count, radius + beyondRadius(node));
  }
  const outline = (angle: number) =>
    square
      ? radius / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle)))
      : radius;
  return loopOf(outline, index, count);
}

/**
 * One of the `count` loops of a node, from the middle of the node, y down: a
 * cubic curve inside a wedge round its own axis, so loops never cross. Its far
 * end lies 28 px past `beyond`, the outline there when that is omitted.
 */
export function loopOf(
  outline: Outline,
  index: number,
  count: number,
  beyond?: number,
): Loop {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const axis = radians(LOOP_START + (LOOP_ARC * (index + 0.5)) / count);
  const half = radians(Math.min(LOOP_HALF_ANGLE, LOOP_HALF_ARC / count));
  /** The direction at an angle clockwise from the top. */
  const toward = (angle: number): Point => ({
    x: Math.sin(angle),
    y: -Math.cos(angle),
  });
  const at = (angle: number, distance: number): Point => {
    const { x, y } = toward(angle);
    return { x: x * distance, y: y * distance };
  };
  const first = outline(axis - half);
  const last = outline(axis + half);
  const control =
    ((8 * ((beyond ?? outline(axis)) + LOOP_REACH)) / Math.cos(half) -
      first -
      last) /
    6;
  const start = at(axis - half, first);
  const controls = [
    at(axis - half, control),
    at(axis + half, control),
  ] as const;
  const end = at(axis + half, last);
  return {
    start,
    controls,
    end,
    far: {
      x: (start.x + 3 * controls[0].x + 3 * controls[1].x + end.x) / 8,
      y: (start.y + 3 * controls[0].y + 3 * controls[1].y + end.y) / 8,
    },
  };
}

/** The far end of a loop, where its name stands, level. */
export function loopLabelPlace(
  node: NodeOutline,
  index: number,
  count: number,
): LabelPlace {
  const { far } = flatLoop(node, index, count);
  return { x: node.x + far.x, y: node.y + far.y, angle: 0 };
}

/** A curve from the outline of a node out and back to the outline. */
export function loopPath(
  node: NodeOutline,
  index: number,
  count: number,
): string {
  const { start, controls, end } = flatLoop(node, index, count);
  const text = ({ x, y }: Point) => `${node.x + x},${node.y + y}`;
  return `M${text(start)}C${text(controls[0])} ${text(controls[1])} ${text(end)}`;
}

/** How far a node reaches from its middle, all four positive. */
export interface Extent {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The room round the outline for the rings, the label and a loop's width. */
const EXTENT_MARGIN = 16;
/** The room round the far end of a loop. */
const LOOP_MARGIN = 8;
/** The size of the font of labels and names, and the longest that is drawn. */
export interface TextSize {
  /** In px. */
  readonly fontSize: number;
  /** In characters. */
  readonly maxLength: number;
}

/** How much of that room a label of 12 px takes under its gap to the node. */
const LABEL_DEPTH = 13;
/** The estimated width of one code point at 12 px; no text is measured. */
const CHARACTER_WIDTH = 6.5;

/** The estimated width of a text as a label shows it, cut. */
export function labelWidth(
  text: string,
  { fontSize, maxLength }: TextSize,
): number {
  const width = (CHARACTER_WIDTH * fontSize) / 12;
  return width * [...cutLabel(text, maxLength)].length;
}

/**
 * The box a node takes on screen with its rings, label and loops. `loops` has
 * one entry per loop in the order of their places: the name that always shows,
 * or null.
 */
export function nodeExtent(
  node: NodeForm,
  label: string,
  loops: readonly (string | null)[],
  text: TextSize,
): Extent {
  const around = node.radius + beyondRadius(node) + EXTENT_MARGIN;
  let left = Math.max(around, labelWidth(label, text) / 2);
  let right = left;
  let top = around;
  // A larger label reaches further down, a smaller one less far.
  let bottom = around + (LABEL_DEPTH * (text.fontSize - 12)) / 12;
  loops.forEach((name, index) => {
    const { far } = flatLoop(node, index, loops.length);
    const side = Math.max(
      LOOP_MARGIN,
      name === null ? 0 : labelWidth(name, text) / 2,
    );
    left = Math.max(left, side - far.x);
    right = Math.max(right, side + far.x);
    top = Math.max(top, LOOP_MARGIN - far.y);
    bottom = Math.max(bottom, LOOP_MARGIN + far.y);
  });
  return { left, right, top, bottom };
}
