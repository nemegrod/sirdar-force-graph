import { describe, expect, it } from 'vitest';
import type { Drawing } from '../../src/core/data/forms.js';
import {
  bandsOf,
  dashCount,
  lowest,
  overhang,
  reach,
  ringPath,
} from '../../src/core/stage/contour.js';
import {
  bendOffset,
  loopOf,
  linkPath,
  loopLabelPlace,
  loopPath,
  nodeExtent,
  nodeReach,
  type NodeOutline,
} from '../../src/core/stage/geometry.js';

const text = { fontSize: 12, maxLength: 24 };
/** Half the side of the square with the area of a circle. */
const square = (radius: number) => (radius * Math.sqrt(Math.PI)) / 2;

describe('nodeReach and nodeExtent', () => {
  it('hold the shape with its clearance, the label and the loops', () => {
    expect(nodeReach(10, false, 6)).toBe(16);
    expect(nodeReach(10, true, 6)).toBeCloseTo(6 + 10 * Math.SQRT2);
    const node = { radius: 22, square: false, picture: null };
    expect(nodeExtent(node, 'a', [], text)).toEqual({
      left: 38,
      right: 38,
      top: 38,
      bottom: 38,
    });
    expect(nodeExtent(node, 'a'.repeat(20), [], text).left).toBe(65);
    // Wider with the font, and no wider than the text as it is cut.
    const wide = { fontSize: 24, maxLength: 24 };
    expect(nodeExtent(node, 'a'.repeat(20), [], wide).left).toBe(130);
    expect(nodeExtent(node, 'a'.repeat(99), [], text).left).toBe(
      (25 * 6.5) / 2,
    );
    // The lower side follows the height of the label.
    expect(nodeExtent(node, 'a', [], wide)).toMatchObject({
      top: 38,
      bottom: 51,
    });
    // One loop stands over the node and reaches 28 px beyond it.
    expect(nodeExtent(node, 'a', [null], text).top).toBeGreaterThanOrEqual(
      22 + 28,
    );
  });
});

/** The numbers of a path, in order. */
const numbers = (path: string) => path.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);

const source: NodeOutline = {
  x: 0,
  y: 0,
  radius: 6,
  square: false,
  picture: null,
};
const target = (radius: number, square: boolean): NodeOutline => ({
  x: 200,
  y: 100,
  radius,
  square,
  picture: null,
});

/** A drawing by its outer contour; nothing else is read here. */
const drawing = (outer: string): Drawing => ({
  forms: [{ d: outer, evenOdd: false, fill: 'red' }],
  outer,
  bottom: 0.6,
  holes: true,
});

/** How far a point lies from the outline of a node, whose sides count. */
function offOutline(node: NodeOutline, x: number, y: number) {
  const dx = x - node.x;
  const dy = y - node.y;
  const distance = node.square
    ? Math.max(Math.abs(dx), Math.abs(dy))
    : Math.hypot(dx, dy);
  return distance - node.radius;
}

describe.each([
  ['the smallest circle', 5, false],
  ['the largest circle', 22, false],
  ['the smallest rounded square', square(5), true],
  ['the largest rounded square', square(22), true],
])('a link to %s', (_, radius, isSquare) => {
  const node = target(radius, isSquare);

  it.each([
    ['straight', { index: 0, count: 1, flipped: false }],
    ['curved', { index: 0, count: 2, flipped: false }],
  ])('ends on the outline, %s', (_, bend) => {
    const [x, y] = numbers(linkPath(source, node, bend)).slice(-2);

    expect(offOutline(node, x!, y!)).toBeCloseTo(0);
  });

  it('has its loop start and end on the outline', () => {
    const [x1, y1, , , , , x2, y2] = numbers(loopPath(node, 0, 1));

    expect(offOutline(node, x1!, y1!)).toBeCloseTo(0);
    expect(offOutline(node, x2!, y2!)).toBeCloseTo(0);
  });
});

describe.each([false, true])(
  'three loops of one node, square %s',
  (isSquare) => {
    const node = target(isSquare ? square(22) : 22, isSquare);
    const three = [0, 1, 2];

    it('have their own paths and name places, beyond the outline', () => {
      const paths = three.map((i) => loopPath(node, i, 3));
      const places = three.map((i) => loopLabelPlace(node, i, 3));

      expect(new Set(paths).size).toBe(3);
      for (const path of paths) {
        const [x1, y1, , , , , x2, y2] = numbers(path);
        expect(offOutline(node, x1!, y1!)).toBeCloseTo(0);
        expect(offOutline(node, x2!, y2!)).toBeCloseTo(0);
      }
      places.forEach((a, i) => {
        expect(a.angle).toBe(0);
        expect(offOutline(node, a.x, a.y)).toBeGreaterThanOrEqual(28 - 1e-6);
        // Clear of the label below the node.
        expect(a.y - node.y).toBeLessThan(node.radius);
        for (const b of places.slice(i + 1)) {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
        }
      });
    });
  },
);

describe('what 2D and 3D share for curves and loops', () => {
  it('offsets two links of a pair to one side of each own direction', () => {
    const first = bendOffset({ index: 0, count: 2, flipped: false });
    const second = bendOffset({ index: 1, count: 2, flipped: true });

    expect(first).not.toBe(0);
    // Measured from the same side, so the opposite link has the same sign.
    expect(second).toBeCloseTo(first);
    expect(bendOffset({ index: 1, count: 2, flipped: false })).toBeCloseTo(
      -first,
    );
    expect(Math.abs(bendOffset({ index: 0, count: 1, flipped: false }))).toBe(
      0,
    );
  });

  it('starts and ends a loop on the outline it is given', () => {
    const outline = (angle: number) => 20 + 5 * Math.sin(angle);
    const { start, end, far } = loopOf(outline, 0, 1);

    for (const { x, y } of [start, end]) {
      // Clockwise from the top, y down.
      const angle = Math.atan2(x, -y);
      expect(Math.hypot(x, y)).toBeCloseTo(outline(angle));
    }
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(outline(0) + 28);
  });
});

describe('a picture', () => {
  /** With a notch from the right to beyond the middle. */
  const notched = drawing(
    'M-0.8 -0.6L0.8 -0.6L0.8 -0.2L-0.4 -0.2L-0.4 0.2L0.8 0.2L0.8 0.6L-0.8 0.6Z',
  );
  const at = (x: number, picture: Drawing | null = notched): NodeOutline => ({
    ...{ x, y: 0, radius: 10, square: false },
    picture,
  });
  const straight = { index: 0, count: 1, flipped: false };

  it('is reached where a line first meets it, else at its size', () => {
    expect(reach(notched, 10, -5, 0)).toBeCloseTo(8);
    expect(reach(notched, 10, 0, 3)).toBeCloseTo(6);
    // Through the notch, whose bottom lies on the other side of the middle.
    expect(reach(notched, 10, 7, 0)).toBe(10);
  });

  it('has lines that end, and begin, on its border', () => {
    const line = (a: NodeOutline, b: NodeOutline) =>
      numbers(linkPath(a, b, straight));
    const expected = (values: number[]) =>
      values.map((value) => expect.closeTo(value));
    expect(line(at(0), at(100))).toEqual(expected([10, 0, 92, 0]));
    expect(line(at(100), at(0))).toEqual(expected([92, 0, 10, 0]));
    // From the middle of a circle, as ever, and where two nodes overlap.
    expect(line(at(0, null), at(100))).toEqual(expected([0, 0, 92, 0]));
    expect(line(at(0), at(17))).toEqual(expected([0, 0, 9, 0]));
    const curve = { index: 0, count: 2, flipped: false };
    const [x, y] = numbers(linkPath(at(0), at(100), curve));
    expect(Math.max(Math.abs(x!) / 8, Math.abs(y!) / 6)).toBeCloseTo(1);
  });

  it('takes the room of the circle of its size, which holds all of it', () => {
    const node = { radius: 10, square: false };
    expect(nodeExtent({ ...node, picture: notched }, 'a', [], text)).toEqual(
      nodeExtent({ ...node, picture: null }, 'a', [], text),
    );
  });

  it('has loops on its border that pass it by 28 px', () => {
    const node = at(0);
    const [x1, y1, , , , , x2, y2] = numbers(loopPath(node, 0, 1));
    expect([y1, y2]).toEqual([expect.closeTo(-6), expect.closeTo(-6)]);
    expect(x1).toBeCloseTo(-x2!);
    expect(loopLabelPlace(node, 0, 1).y).toBeCloseTo(-38);
  });

  /** The distance of a point to the contour of a drawing, in px. */
  const away = ({ outer }: Drawing, size: number, x: number, y: number) => {
    const n = numbers(outer).map((value) => value * size);
    let least = Infinity;
    for (let i = 0; i < n.length; i += 2) {
      const [x1, y1] = [n[i]!, n[i + 1]!];
      const [dx, dy] = [
        n[(i + 2) % n.length]! - x1,
        n[(i + 3) % n.length]! - y1,
      ];
      const share = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
      const t = Math.min(1, Math.max(0, share));
      least = Math.min(least, Math.hypot(x - x1 - t * dx, y - y1 - t * dy));
    }
    return least;
  };

  it.each([
    [10, 4],
    [10, 12],
    [60, 8],
    [400, 4],
  ])('of size %i has one ring at an even %i px', (size, distance) => {
    // A cavity whose mouth is narrower than any ring.
    const jar = drawing(
      'M-0.8 -0.6L-0.005 -0.6L-0.005 -0.4L-0.6 -0.4L-0.6 0.4L0.6 0.4L0.6 -0.4L0.005 -0.4L0.005 -0.6L0.8 -0.6L0.8 0.6L-0.8 0.6Z',
    );
    const ring = ringPath(jar, size, distance);
    expect(ring.match(/M/g)).toHaveLength(1);
    const points = numbers(ring);
    for (let i = 0; i < points.length; i += 2) {
      const far = away(jar, size, points[i]!, points[i + 1]!);
      expect(Math.abs(far - distance)).toBeLessThan(0.1);
    }
  });

  it('has a ring for each part, and one where they would cross', () => {
    const parts = drawing('M-1 -0.1L-0.2 -0.1L-0.2 0Z M0.2 0L1 0L1 0.1Z');
    // The parts are 40 px from each other, and then 4.
    expect(ringPath(parts, 100, 4).match(/M/g)).toHaveLength(2);
    expect(ringPath(parts, 10, 4).match(/M/g)).toHaveLength(1);
  });
});

describe('a picture with lines', () => {
  const frame = 'M-0.8 -0.6L0.8 -0.6L0.8 0.6L-0.8 0.6Z';
  /** 0.2 wide at any size, or 2 px. */
  const lined = (fixed: boolean): Drawing => ({
    ...drawing(frame),
    forms: [
      {
        d: frame,
        evenOdd: false,
        line: {
          ...{ color: 'red', width: fixed ? 2 : 0.2, dash: [0.1, 0.1] },
          ...{ join: 'miter', cap: 'butt' },
          ...(fixed ? { fixed: true } : {}),
        },
      },
    ],
  });

  it.each([
    [false, 10, 1],
    [false, 40, 4],
    [true, 10, 1],
    [true, 40, 1],
  ])('adds half a width, fixed %s at size %i', (fixed, size, half) => {
    const picture = lined(fixed);
    expect(reach(picture, size, 1, 0)).toBeCloseTo(0.8 * size + half);
    expect(reach(picture, size, 0, -1)).toBeCloseTo(0.6 * size + half);
    // Round at the corner.
    expect(reach(picture, size, 4, 3)).toBeCloseTo(size + half);
    expect(overhang(picture, size)).toBeCloseTo(half);
    expect(lowest(picture, size)).toBeCloseTo(0.6 * size + half);
    expect(bandsOf(picture, size)).toEqual([
      { d: frame, width: 0 },
      { d: frame, width: 2 * half },
    ]);
    const across = numbers(ringPath(picture, size, 4)).filter(
      (_, i) => !(i % 2),
    );
    expect(Math.max(...across)).toBeCloseTo(0.8 * size + half + 4, 1);
    const node = { x: 0, y: 0, radius: size, square: false, picture };
    expect(nodeExtent(node, 'a', [], text).left).toBeCloseTo(size + half + 16);
    expect(loopLabelPlace(node, 0, 1).y).toBeCloseTo(-size - half - 28);
  });

  it('meets an open line that runs across the way', () => {
    const line = { ...lined(false).forms[0]!, d: 'M0.5 -0.5L0.5 0.5' };
    const picture = { ...drawing('M0 0L0 0.1L-0.1 0Z'), forms: [line] };
    expect(reach(picture, 10, 1, 0)).toBeCloseTo(6);
    expect(reach(picture, 10, -1, 9)).toBeCloseTo(1, 0);
  });

  it('counts the dashes at the size of the node', () => {
    const count = (fixed: boolean, size: number) => {
      const picture = lined(fixed);
      return dashCount(picture, picture.forms[0]!, size);
    };
    // The frame is 5.6 round.
    expect(count(false, 10)).toBeCloseTo(56);
    expect(count(false, 40)).toBeCloseTo(56);
    expect(count(true, 40)).toBeCloseTo(56 * 40);
  });

  it('gets a round ring when an exact one would take too long', () => {
    const zigzag = Array.from(
      { length: 20_000 },
      (_, i) => `L${i % 2 ? 0.6 : -0.6} ${(i % 7) / 10}`,
    );
    const line = { ...lined(true).forms[0]!, d: `M0 0${zigzag.join('')}` };
    const picture = { ...drawing(frame), forms: [line] };
    expect(ringPath(picture, 60, 4)).toMatch(/^M\S+ 0A/);
  });
});
