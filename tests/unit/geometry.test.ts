import { describe, expect, it } from 'vitest';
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
    const node = { radius: 22, square: false };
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
    // One loop stands over the node and reaches 28 px beyond it.
    expect(nodeExtent(node, 'a', [null], text).top).toBeGreaterThanOrEqual(
      22 + 28,
    );
  });
});

/** The numbers of a path, in order. */
const numbers = (path: string) => path.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);

const source: NodeOutline = { x: 0, y: 0, radius: 6, square: false };
const target = (radius: number, square: boolean): NodeOutline => ({
  x: 200,
  y: 100,
  radius,
  square,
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
