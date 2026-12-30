/*
 * What a pointer position hits in the 3D graph; pure. It works with the same
 * viewpoint and the same sizes as the picture, all in CSS px of the stage.
 */
import { Box3, Ray, Sphere, Vector3 } from 'three';
import type { LinkId, NodeId } from '../core/data/graph.js';
import type { Point } from '../core/view/types.js';
import { HIT_RADIUS } from '../core/stage/marks.js';
import { eye, focal, project } from './viewpoint.js';
import type { Frame, Projected, Viewpoint } from './viewpoint.js';

/** How near a line the pointer finds it, in px; a dashed one less far. */
const LINK_REACH = 5;
const DASHED_REACH = 4;
/** How far beyond the edge of a wide line, as in 2D. */
const EDGE_ROOM = 2;
/** The height of the box round a name, in px. */
const NAME_HEIGHT = 16;

export type Hit =
  | { readonly kind: 'node'; readonly node: NodeId }
  | { readonly kind: 'link'; readonly link: LinkId }
  | null;

export interface PickNode {
  readonly id: NodeId;
  readonly at: Vector3;
  /** Half the width of the form. */
  readonly radius: number;
  /** A cube, along the axes of the world; else a sphere. */
  readonly square: boolean;
}

export interface PickLink {
  readonly id: LinkId;
  /** The line as it is drawn, up to the tip of its head, in px. */
  readonly points: readonly Projected[];
  readonly dashed: boolean;
  /** The width of the line, in px. */
  readonly width: number;
  /** Where a name that always shows stands; null for every other link. */
  readonly name: {
    readonly x: number;
    readonly y: number;
    readonly depth: number;
    readonly width: number;
  } | null;
}

export interface PickScene {
  /** The drawn nodes only. */
  readonly nodes: readonly PickNode[];
  readonly links: readonly PickLink[];
  readonly view: Viewpoint;
  readonly frame: Frame;
}

/** The line of sight through a point of the stage. */
function sight(at: Point, view: Viewpoint, frame: Frame): Ray {
  const direction = new Vector3(
    at.x - frame.middle.x,
    frame.middle.y - at.y,
    -focal(frame),
  )
    .normalize()
    .applyQuaternion(view.turn);
  return new Ray(eye(view, frame), direction);
}

/**
 * The node under the pointer: one whose form it is over, or whose middle is
 * within `HIT_RADIUS`. Of several the nearest to the viewer: where the pointer
 * is over a form, by the depth at which it sees it.
 */
function pickNode(at: Point, { nodes, view, frame }: PickScene): NodeId | null {
  const ray = sight(at, view, frame);
  const forward = new Vector3(0, 0, -1).applyQuaternion(view.turn);
  const depthOf = (point: Vector3) =>
    point.clone().sub(ray.origin).dot(forward);
  // How far a cube reaches toward the viewer, in half widths.
  const cubeReach =
    Math.abs(forward.x) + Math.abs(forward.y) + Math.abs(forward.z);

  let best: NodeId | null = null;
  let bestDepth = Infinity;
  for (const { id, at: middle, radius, square } of nodes) {
    const met = square
      ? ray.intersectBox(
          new Box3(
            middle.clone().subScalar(radius),
            middle.clone().addScalar(radius),
          ),
          new Vector3(),
        )
      : ray.intersectSphere(new Sphere(middle, radius), new Vector3());
    let depth: number;
    if (met !== null) {
      depth = depthOf(met);
    } else {
      const { x, y } = project(middle, view, frame);
      if (Math.hypot(at.x - x, at.y - y) > HIT_RADIUS) continue;
      depth = depthOf(middle) - radius * (square ? cubeReach : 1);
    }
    if (depth < bestDepth) {
      best = id;
      bestDepth = depth;
    }
  }
  return best;
}

/**
 * The node whose edge is nearest to a point that need not be on it, at most so
 * many px away. The form counts as a circle, as wide as it is drawn.
 */
export function pickNear(
  at: Point,
  { nodes, view, frame }: Pick<PickScene, 'nodes' | 'view' | 'frame'>,
  within: number,
): NodeId | null {
  let nearest: NodeId | null = null;
  let least = within;
  for (const { id, at: middle, radius } of nodes) {
    const { x, y, scale } = project(middle, view, frame);
    const away = Math.hypot(at.x - x, at.y - y) - radius * scale;
    if (away > least) continue;
    nearest = id;
    least = away;
  }
  return nearest;
}

/** The distance from a point to a piece of a line, in px. */
function distanceTo(at: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const along =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length),
        );
  return Math.hypot(at.x - a.x - along * dx, at.y - a.y - along * dy);
}

/** The link whose name is under the pointer; of several the nearest. */
function pickName(at: Point, links: readonly PickLink[]): LinkId | null {
  let best: LinkId | null = null;
  let bestDepth = Infinity;
  for (const { id, name } of links) {
    if (name === null || name.depth >= bestDepth) continue;
    if (
      Math.abs(at.x - name.x) <= name.width / 2 &&
      Math.abs(at.y - name.y) <= NAME_HEIGHT / 2
    ) {
      best = id;
      bestDepth = name.depth;
    }
  }
  return best;
}

function pickLine(at: Point, links: readonly PickLink[]): LinkId | null {
  let best: LinkId | null = null;
  let bestDistance = Infinity;
  for (const { id, points, dashed, width } of links) {
    const reach = Math.max(
      dashed ? DASHED_REACH : LINK_REACH,
      width / 2 + EDGE_ROOM,
    );
    for (let index = 1; index < points.length; index += 1) {
      const distance = distanceTo(at, points[index - 1]!, points[index]!);
      if (distance <= reach && distance < bestDistance) {
        best = id;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** A node wins over a link, a name over a line. */
export function pick(at: Point, scene: PickScene): Hit {
  const node = pickNode(at, scene);
  if (node !== null) return { kind: 'node', node };
  const link = pickName(at, scene.links) ?? pickLine(at, scene.links);
  return link === null ? null : { kind: 'link', link };
}
