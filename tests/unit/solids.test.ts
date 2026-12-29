// @vitest-environment jsdom
/** What 3D makes of a picture and of a mesh, judged by its triangles. */
import { describe, expect, it } from 'vitest';
import { solidOf } from '../../src/3d/solids.js';
import type { Solid } from '../../src/3d/solids.js';
import type { Drawing } from '../../src/core/data/forms.js';
import { svgShape } from '../../src/core/index.js';
import type { GraphMesh } from '../../src/core/index.js';

const loop = (...points: [number, number][]) =>
  `${points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('')}Z`;
const box = (x: number, y: number, width: number, height: number) =>
  loop([x, y], [x + width, y], [x + width, y + height], [x, y + height]);

/** Two squares with a slanted cut, a hole, and a bar over the hole's edge. */
const drawing: Drawing = {
  forms: [
    {
      d:
        loop([-0.7, -0.7], [0.2, -0.7], [0.7, 0.7], [-0.7, 0.7]) +
        box(-0.4, -0.4, 0.4, 0.4),
      evenOdd: true,
      fill: '#0000ff',
    },
    { d: box(-0.2, -0.1, 0.4, 0.3), evenOdd: false, fill: '#ff0000' },
  ],
  outer: loop([-0.7, -0.7], [0.2, -0.7], [0.7, 0.7], [-0.7, 0.7]),
  bottom: 0.7,
  holes: true,
};
/** The slanted form, less the hole, and the part of the hole under the bar. */
const AREA = ((0.9 + 1.4) / 2) * 1.4 - 0.16 + 0.2 * 0.1;
const BAR = 0.4 * 0.3;

type Vector = [number, number, number];
const minus = (a: Vector, b: Vector): Vector => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function trianglesOf({ positions, normals, fills }: Solid) {
  const at = (values: Float32Array, corner: number) =>
    [...values.subarray(corner * 3, corner * 3 + 3)] as Vector;
  return Array.from({ length: fills.length / 3 }, (_, i) => {
    const corners = [0, 1, 2].map((k) => at(positions, i * 3 + k));
    const [a, b, c] = corners as [Vector, Vector, Vector];
    const turned = cross(minus(b, a), minus(c, a));
    return {
      corners: [a, b, c] as const,
      normal: at(normals, i * 3),
      fill: fills[i * 3]!,
      turned,
      area: Math.hypot(...turned) / 2,
    };
  });
}

it('is closed, faces outward and is as large as the picture', () => {
  const triangles = trianglesOf(solidOf(drawing));

  // Each edge is run through as often one way as the other.
  const runs = new Map<string, number>();
  for (const { corners } of triangles) {
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % 3]!;
      const [key, back] = [`${from}|${to}`, `${to}|${from}`];
      runs.set(key, (runs.get(key) ?? 0) + 1);
      runs.set(back, (runs.get(back) ?? 0) - 1);
    });
  }
  expect([...runs.values()].filter((count) => count !== 0)).toEqual([]);

  // The order of the corners and the normal say the same side.
  for (const { turned, normal, area } of triangles) {
    expect(area).toBeGreaterThan(0);
    expect(dot(turned, normal) / (2 * area)).toBeCloseTo(1, 3);
  }
  // Positive only when that side is the outer one.
  const volume = triangles.reduce(
    (sum, { corners: [a, b, c] }) => sum + dot(a, cross(b, c)) / 6,
    0,
  );
  expect(volume).toBeCloseTo(AREA, 2);
});

it('has the picture on both faces, without what is covered', () => {
  const triangles = trianglesOf(solidOf(drawing));
  const area = (z: number, form: number) =>
    triangles
      .filter(({ normal, fill }) => normal[2] === z && fill === form)
      .reduce((sum, triangle) => sum + triangle.area, 0);
  for (const z of [1, -1]) {
    expect(area(z, 0)).toBeCloseTo(AREA - BAR, 2);
    expect(area(z, 1)).toBeCloseTo(BAR, 2);
  }
  // An edge has the number of the form at it: in the hole, where the bar reaches
  // into it, that of the bar. Else no edge is the bar's.
  const inBar = triangles.filter(
    ({ normal, fill }) => normal[2] === 0 && fill === 1,
  );
  const length = inBar.reduce((sum, triangle) => sum + triangle.area, 0);
  expect(length).toBeCloseTo(0.2 + 0.1, 2);
  for (const { corners } of inBar) {
    for (const [x, y] of corners) {
      expect(x).toBeGreaterThan(-0.21);
      expect(x).toBeLessThan(0.01);
      expect(y).toBeGreaterThan(-0.01);
      expect(y).toBeLessThan(0.11);
    }
  }
  expect(triangles.every(({ fill }) => fill === 0 || fill === 1)).toBe(true);
  // y runs up: the bar, below the middle in the picture, reaches further down.
  const bar = triangles
    .filter(({ fill }) => fill === 1)
    .flatMap(({ corners }) => corners.map(([, y]) => y));
  expect(Math.min(...bar)).toBeCloseTo(-0.2, 2);
  expect(solidOf(drawing).colours).toEqual(['#0000ff', '#ff0000']);
  expect(solidOf(drawing).current).toEqual([false, false]);
  expect(solidOf(drawing)).toBe(solidOf(drawing));
  // Four corners outside: in front, behind and across; none in the hole.
  expect(solidOf(drawing).edges).toHaveLength(4 * 3 * 6);
});

it('has no triangles where nothing is filled', () => {
  const line = loop([0, 0], [1, 0]);
  const forms = [{ d: line, evenOdd: false, fill: '#0000ff' }];
  const solid = solidOf({ forms, outer: line, bottom: 0, holes: false });
  expect(solid.positions).toHaveLength(0);
});

it('has only the forms with a fill, in their places', () => {
  const [plate, bar] = drawing.forms;
  const line = {
    ...{ color: 'red', width: 0.1 },
    ...({ join: 'miter', cap: 'butt' } as const),
  };
  const alone = { d: bar!.d, evenOdd: false, line };
  const both = solidOf({ ...drawing, forms: [alone, { ...plate!, line }] });
  expect(both.colours).toEqual(['#000', '#0000ff']);
  expect(both.current).toEqual([false, false]);
  expect(new Set(both.fills)).toEqual(new Set([1]));

  const none = solidOf({ ...drawing, forms: [alone] });
  expect(none.positions).toHaveLength(0);
  expect(none.border).toHaveLength(0);
  // The rim is that of the contour.
  expect(none.edges).toHaveLength(4 * 3 * 6);
});

it("has the node's place at its middle, and the size of the picture", () => {
  const shape = svgShape('<svg><path d="M100 50H140V60L130 80H100Z"/></svg>');
  const { positions } = solidOf(shape.drawing as Drawing);
  const along = (axis: number) => positions.filter((_, i) => i % 3 === axis);
  for (const axis of [0, 1, 2]) {
    const values = along(axis);
    expect(Math.min(...values) + Math.max(...values)).toBeCloseTo(0, 2);
  }
  expect([Math.min(...along(2)), Math.max(...along(2))]).toEqual([-0.5, 0.5]);
  const [x, y] = [along(0), along(1)];
  const farthest = Math.max(
    ...[...x].map((value, i) => Math.hypot(value, y[i]!)),
  );
  expect(farthest).toBeCloseTo(1, 2);
});

describe('a mesh', () => {
  /** A pyramid of three sides without a base, far from its origin. */
  const mesh: GraphMesh = {
    corners: [100, 0, 0, 104, 0, 0, 100, 2, 0, 100, 0, 1],
    triangles: [0, 1, 2, 0, 3, 1, 0, 2, 3],
    color: 'teal',
  };

  it('keeps its proportions, is flat and has each edge once', () => {
    const solid = solidOf(mesh)!;
    const triangles = trianglesOf(solid);
    const middle = [102, 1, 0.5];
    const radius = Math.hypot(2, 1, 0.5);
    mesh.triangles.forEach((corner, i) => {
      const at = triangles[Math.floor(i / 3)]!.corners[i % 3]!;
      at.forEach((value, axis) => {
        const given = mesh.corners[3 * corner + axis]!;
        expect(value).toBeCloseTo((given - middle[axis]!) / radius, 5);
      });
    });
    expect(triangles.map(({ normal }) => normal.map(Math.round))).toEqual([
      [0, 0, 1],
      [0, 1, 0],
      [1, 0, 0],
    ]);
    expect(solid.colours).toEqual(['teal']);
    expect(solid.current).toEqual([false]);
    expect(solid.edges).toHaveLength(6 * 6);
  });

  it('has the colour of the node, else grey, without one of its own', () => {
    for (const color of [undefined, 'no colour', 'var(--x)', 7]) {
      const given = { ...mesh, color } as GraphMesh;
      expect(solidOf(given)!.colours).toEqual(['#8a8883']);
      expect(solidOf(given)!.current).toEqual([true]);
    }
  });

  it('is made of very large numbers too', () => {
    const corners = [-1e308, 0, 0, 1e308, 0, 0, 0, 1e308, 0];
    const { positions } = solidOf({ corners, triangles: [0, 1, 2] })!;
    expect(positions.every(Number.isFinite)).toBe(true);
    expect(Math.hypot(positions[0]!, positions[1]!)).toBeCloseTo(1);
  });

  const { corners, triangles } = mesh;
  const claimed: number[] = [];
  claimed.length = 3 * 2 ** 30;
  it.each<[string, unknown, unknown]>([
    ['no triangle', corners, []],
    ['no corner', [], [0, 1, 2]],
    ['half a corner', corners.slice(1), triangles],
    ['half a triangle', corners, [0, 1]],
    ['an infinite number', [...corners.slice(1), Infinity], triangles],
    ['a text', [...corners.slice(1), '1'], triangles],
    ['a corner that is not there', corners, [0, 1, 4]],
    ['a corner below 0', corners, [0, 1, -1]],
    ['a broken corner', corners, [0, 1, 1.5]],
    ['all corners in one place', [3, 4, 5, 3, 4, 5, 3, 4, 5], [0, 1, 2]],
    ['a claimed length', claimed, triangles],
    ['a claimed number of triangles', corners, claimed],
  ])('cannot be used with %s', (_, corners, triangles) => {
    expect(solidOf({ corners, triangles } as GraphMesh)).toBeNull();
  });
});
