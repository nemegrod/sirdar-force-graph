/** Links of the 3D graph as numbers: curves, loops, heads, dashes. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { linkLabelPlace } from '../../src/core/stage/geometry.js';
import { linkLine, stripTriangles } from '../../src/3d/lines.js';
import { pick } from '../../src/3d/pick.js';
import { solidOf } from '../../src/3d/solids.js';
import type { LineEnd, LineInput } from '../../src/3d/lines.js';
import {
  frontView,
  nearLimit,
  project,
  turnBy,
} from '../../src/3d/viewpoint.js';
import type { Frame, Projected, Viewpoint } from '../../src/3d/viewpoint.js';
import { handMesh } from '../helpers/graphs.js';

const frame: Frame = { width: 1000, height: 700, middle: { x: 500, y: 320 } };
const front = frontView();
const turns: Viewpoint[] = [
  front,
  turnBy(front, 100, 0),
  turnBy(front, 130, -70),
  turnBy(front, -310, 215),
];

const end = (
  x: number,
  y: number,
  z: number,
  { square = false, radius = 12 } = {},
): LineEnd => ({
  at: new Vector3(x, y, z),
  radius,
  square,
  solid: null,
  half: 0,
  body: square ? radius * Math.sqrt(3) : radius,
});

const link = (
  source: LineEnd,
  target: LineEnd,
  {
    open = false,
    index = 0,
    count = 1,
    flipped = false,
  }: { open?: boolean } & Partial<LineInput['bend']> = {},
): LineInput => ({
  source,
  target,
  loop: source === target,
  bend: { index, count, flipped },
  open,
});

/** How far a point of space is from the surface of the node. */
function offSurface({ at, radius, square }: LineEnd, point: Vector3) {
  const d = point.clone().sub(at);
  const distance = square
    ? Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z))
    : d.length();
  return distance - radius;
}

const apart = (a: Projected, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe('a straight link', () => {
  const source = end(-100, 0, 0);
  const target = end(100, 0, 0);

  it('ends at the base of the cone of a filled head, whose tip touches', () => {
    const line = linkLine(link(source, target), front, frame);

    expect(line.points).toHaveLength(2);
    expect(line.points[0]!.x).toBeCloseTo(400);
    expect(line.points[1]!.x).toBeCloseTo(500 + 100 - 12 - 7);
    expect(line.cone!.tip.toArray()).toEqual([88, 0, 0]);
    expect(line.cone!.direction.x).toBeCloseTo(1);
    expect(line.open).toEqual([]);
    expect([line.name!.x, line.name!.y]).toEqual([500, 320]);
  });

  it('has an open head 6 by 6 at the surface for an open head', () => {
    const line = linkLine(link(source, target, { open: true }), front, frame);

    expect(line.cone).toBeNull();
    expect(line.points.at(-1)!.x).toBeCloseTo(588);
    expect(line.open).toHaveLength(2);
    for (const [outer, tip] of line.open) {
      expect(tip.x).toBeCloseTo(588);
      expect(Math.abs(outer.x - 582)).toBeLessThan(0.1);
      expect(Math.abs(Math.abs(outer.y - 320) - 3)).toBeLessThan(0.1);
    }
    expect(line.open[0]![0].y).not.toBeCloseTo(line.open[1]![0].y);
  });

  it.each([false, true])(
    'puts the head on the surface at every turn, cube %s',
    (square) => {
      const to = end(90, 60, -40, { square, radius: 19.5 });
      const from = end(-80, -30, 50);
      for (const view of turns) {
        const { cone } = linkLine(link(from, to), view, frame);
        expect(offSurface(to, cone!.tip)).toBeCloseTo(0);
        const toMiddle = to.at.clone().sub(cone!.tip).normalize();
        expect(cone!.direction.distanceTo(toMiddle)).toBeCloseTo(0);
      }
    },
  );
});

it('ends and starts on the sphere round a mesh', () => {
  const solid = solidOf(handMesh(), 10)!;
  const mesh = (x: number): LineEnd => ({
    ...end(x, 0, 0, { radius: 20 }),
    solid,
  });
  const { cone, points } = linkLine(link(mesh(-100), mesh(100)), front, frame);
  expect(cone!.tip.x).toBeCloseTo(80);
  expect(points[0]!.x).toBeCloseTo(420, 0);
});

describe('a link of a tile', () => {
  const box = (h: number) => `M-${h} -${h}L${h} -${h}L${h} ${h}L-${h} ${h}Z`;
  /** A frame from 0.4 to 0.6 of the size on each side. */
  const solid = solidOf(
    {
      forms: [{ d: box(0.6) + box(0.4), evenOdd: true, fill: 'red' }],
      outer: box(0.6),
      bottom: 0.6,
      holes: true,
    },
    10,
  );
  const tile = (x: number, y: number, z: number): LineEnd => ({
    ...end(x, y, z, { radius: 20 }),
    solid,
    // 4 px thick.
    half: 0.1,
  });
  const source = end(0, 0, 0);
  const tipAt = (target: LineEnd) =>
    linkLine(link(source, target), front, frame)
      .cone!.tip.sub(target.at)
      .toArray();
  const expectTip = (target: LineEnd, place: readonly number[]) =>
    tipAt(target).forEach((value, axis) =>
      expect(value).toBeCloseTo(place[axis]!, 1),
    );

  it('ends on its edge, its face, or through a hole on the sphere', () => {
    // In the plane of the tile: the outer edge.
    expectTip(tile(-100, 0, 0), [12, 0, 0]);
    // Down on the face, 10 out for 2 up.
    expectTip(tile(-100, 0, -20), [10, 0, 2]);
    // Steeper it comes into the hole and goes through.
    const steep = new Vector3(4, 0, 2).setLength(20);
    expectTip(tile(-100, 0, -50), steep.toArray());
    expectTip(tile(0, 0, -100), [0, 0, 20]);
  });

  it('starts at the tile, unless the two are too near', () => {
    const first = (from: LineEnd, to: LineEnd, count = 1) =>
      linkLine(link(from, to, { count }), front, frame).points[0]!;
    expect(first(tile(-100, 0, 0), end(100, 0, 0)).x).toBeCloseTo(412, 0);
    expect(first(tile(-100, 0, 0), end(100, 0, 0), 2).x).toBeGreaterThan(411);
    expect(first(tile(-10, 0, 0), end(10, 0, 0)).x).toBeCloseTo(490, 0);
  });

  it('is a loop from the tile and back, as long as that of a sphere', () => {
    const [own, round] = [tile(0, 0, 0), end(0, 0, 0, { radius: 20 })].map(
      (node) => linkLine(link(node, node), front, frame),
    );
    expect(own!.name!.x).toBeCloseTo(round!.name!.x);
    expect(own!.name!.y).toBeCloseTo(round!.name!.y);
    const { x, y } = own!.cone!.tip;
    expect(Math.max(Math.abs(x), Math.abs(y))).toBeCloseTo(12, 1);
  });
});

describe('two links between the same two nodes', () => {
  const pair = (a: LineEnd, b: LineEnd) => [
    link(a, b, { index: 0, count: 2 }),
    link(b, a, { index: 1, count: 2, flipped: true }),
  ];

  it('curve apart, from the front to the sides of 2D', () => {
    // Their middle is the middle of the view; y is down in 2D.
    const a = end(-100, -40, 0);
    const b = end(100, 40, 0);
    const flat = (node: LineEnd) => ({
      x: node.at.x,
      y: -node.at.y,
      radius: node.radius,
      square: false,
    });
    const names = pair(a, b).map((input) => {
      const line = linkLine(input, front, frame);
      expect(line.points).toHaveLength(17);
      const place = linkLabelPlace(
        flat(input.source),
        flat(input.target),
        input.bend,
      );
      expect(line.name!.x).toBeCloseTo(500 + place.x);
      expect(line.name!.y).toBeCloseTo(320 + place.y);
      return line.name!;
    });

    expect(apart(names[0]!, names[1]!)).toBeGreaterThan(10);
    expect((names[0]!.x + names[1]!.x) / 2).toBeCloseTo(500);
  });

  it('stay apart when they point at the viewer', () => {
    const [one, two] = pair(end(0, 0, -80), end(0, 0, 80)).map(
      (input) => linkLine(input, front, frame).name!,
    );

    expect(apart(one!, two!)).toBeGreaterThan(10);
    expect((one!.x + two!.x) / 2).toBeCloseTo(500);
  });
});

describe('the loops of one node', () => {
  it.each([false, true])(
    'are three paths with heads on the surface at every turn, cube %s',
    (square) => {
      const node = end(30, -20, 40, { square, radius: 19.5 });
      for (const view of turns) {
        const lines = [0, 1, 2].map((index) =>
          linkLine(link(node, node, { index, count: 3 }), view, frame),
        );
        lines.forEach((line, i) => {
          expect(line.points).toHaveLength(25);
          expect(offSurface(node, line.cone!.tip)).toBeCloseTo(0);
          // The loop reaches well beyond the node.
          const middle = project(node.at, view, frame);
          expect(apart(line.name!, middle)).toBeGreaterThan(30);
          for (const other of lines.slice(i + 1)) {
            expect(apart(line.name!, other.name!)).toBeGreaterThan(20);
          }
        });
      }
    },
  );

  it('has an open head for an open head', () => {
    const node = end(0, 0, 0, { square: true });
    const line = linkLine(link(node, node, { open: true }), turns[2]!, frame);

    expect(line.cone).toBeNull();
    expect(line.open).toHaveLength(2);
    expect(apart(line.points.at(-1)!, line.open[0]![1])).toBeCloseTo(0);
  });
});

describe('dashes and widths', () => {
  it('are 6 and 4 px on screen, over the joints, 1.5 px wide', () => {
    const at = (x: number, depth: number) => ({
      x,
      y: 100,
      depth,
      scale: 1,
    });
    const { positions } = stripTriangles(
      [
        {
          points: [at(0, 900), at(4, 500), at(25, 300)],
          width: 1.5,
          dash: [6, 4],
          colour: [0, 0, 0],
        },
      ],
      frame,
    );
    // Six corners of three numbers for each quad.
    const quads = [];
    for (let i = 0; i < positions.length; i += 18) {
      const corners = [0, 3, 6, 9, 12, 15].map((c) => ({
        x: ((positions[i + c]! + 1) / 2) * frame.width,
        y: ((1 - positions[i + c + 1]!) / 2) * frame.height,
      }));
      const xs = corners.map(({ x }) => x);
      const ys = corners.map(({ y }) => y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1.5, 3);
      quads.push([Math.min(...xs), Math.max(...xs)].map(Math.round));
    }

    expect(quads).toEqual([
      [0, 4],
      [4, 6],
      [10, 16],
      [20, 25],
    ]);
  });
});

describe('the near limit', () => {
  it('cuts a line there, and leaves out the head of what is beyond', () => {
    const near = nearLimit(frame);
    // The viewer of the front view stands about 960 units out.
    const source = end(-100, 0, 0);
    const target = end(100, 0, 900);
    expect(project(target.at, front, frame).depth).toBeLessThan(near);

    for (const open of [false, true]) {
      const line = linkLine(link(source, target, { open }), front, frame);
      expect(line.points).toHaveLength(2);
      expect(line.points[1]!.depth).toBeCloseTo(near);
      expect(line.cone).toBeNull();
      expect(line.open).toEqual([]);
    }
  });
});

describe('what the pointer finds of a line', () => {
  it.each([
    ['a solid line', false, 1.5, 5],
    ['a dashed line', true, 1.5, 4],
    ['a wide line', false, 12, 8],
  ])('is %s within its reach', (_, dashed, width, reach) => {
    const { points } = linkLine(
      link(end(-100, 0, 0), end(100, 0, 0)),
      front,
      frame,
    );
    const at = (y: number) =>
      pick(
        { x: 500, y: 320 + y },
        {
          nodes: [],
          links: [{ id: 'e', points, dashed, width, name: null }],
          view: front,
          frame,
        },
      );

    expect(at(reach - 0.1)).toEqual({ kind: 'link', link: 'e' });
    expect(at(reach + 0.1)).toBeNull();
  });
});
