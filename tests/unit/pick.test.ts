/** What a pointer position hits in the 3D graph. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { pick, pickNear } from '../../src/3d/pick.js';
import type { PickNode } from '../../src/3d/pick.js';
import { frontView, project } from '../../src/3d/viewpoint.js';
import type { Frame } from '../../src/3d/viewpoint.js';

const frame: Frame = { width: 1000, height: 700, middle: { x: 500, y: 350 } };
const view = frontView();

const node = (
  id: string,
  [x, y, z]: [number, number, number],
  radius: number,
  square = false,
) =>
  ({
    id: id as PickNode['id'],
    at: new Vector3(x, y, z),
    radius,
    square,
  }) satisfies PickNode;

const hit = (x: number, y: number, ...nodes: PickNode[]) => {
  const found = pick({ x, y }, { nodes, links: [], view, frame });
  return found?.kind === 'node' ? String(found.node) : null;
};

describe.each([
  ['spheres', false],
  ['cubes', true],
])('nodes behind each other, %s', (_, square) => {
  it.each([
    ['a small one in front of a large one', 100, -100, 'small'],
    ['a large one in front of a small one', -100, 100, 'large'],
  ])('%s: the nearest is meant', (__, smallZ, largeZ, expected) => {
    const small = node('small', [0, 0, smallZ], 8, square);
    const large = node('large', [0, 0, largeZ], 30, square);

    expect(hit(500, 350, small, large)).toBe(expected);
    expect(hit(500, 350, large, small)).toBe(expected);
  });
});

describe('the reach of a node', () => {
  it('is 10 px round the middle of a small form', () => {
    const small = node('small', [0, 0, 0], 3);

    expect(hit(509.5, 350, small)).toBe('small');
    expect(hit(500, 340.5, small)).toBe('small');
    expect(hit(510.5, 350, small)).toBeNull();
    expect(hit(508, 358, small)).toBeNull();
  });

  it('is the whole of a large form', () => {
    const large = node('large', [0, 0, 0], 30);

    expect(hit(525, 350, large)).toBe('large');
    expect(hit(535, 350, large)).toBeNull();
  });

  it('takes the corner of a cube, which a sphere does not have', () => {
    const corner = project(new Vector3(27, 27, 30), view, frame);

    expect(hit(corner.x, corner.y, node('c', [0, 0, 0], 30, true))).toBe('c');
    expect(hit(corner.x, corner.y, node('s', [0, 0, 0], 30))).toBeNull();
  });
});

it('finds for a finger the node whose edge is nearest, within a reach', () => {
  const near = (x: number, y: number, ...nodes: PickNode[]) =>
    pickNear({ x, y }, { nodes, view, frame }, 12);
  const large = node('large', [0, 0, 0], 30);
  const small = node('small', [50, 0, 0], 5);
  expect(near(500, 391, large, small)).toBe('large');
  expect(near(500, 393, large, small)).toBeNull();
  // Between the two, nearer to the edge of the small one.
  expect(near(539, 350, large, small)).toBe('small');
  expect(near(539, 350, small, large)).toBe('small');
  expect(near(533, 350, small, large)).toBe('large');
  expect(near(500, 350, small, large)).toBe('large');
});
