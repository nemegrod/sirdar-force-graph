// @vitest-environment jsdom
/** What 3D makes of a picture and of a mesh, judged by its triangles. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { solidOf, solidReach } from '../../src/3d/solids.js';
import type { Solid } from '../../src/3d/solids.js';
import type { Drawing } from '../../src/core/data/forms.js';
import { svgShape } from '../../src/core/index.js';
import type { GraphMesh, WholeMesh } from '../../src/core/index.js';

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
  const triangles = trianglesOf(solidOf(drawing, 10));

  expect(openEdges(triangles)).toEqual([]);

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
  const triangles = trianglesOf(solidOf(drawing, 10));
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
  expect(solidOf(drawing, 10).colours).toEqual(['#0000ff', '#ff0000']);
  expect(solidOf(drawing, 10).current).toEqual([false, false]);
  expect(solidOf(drawing, 40)).toBe(solidOf(drawing, 10));
  expect(solidOf(drawing, 10).reach).toBe(1);
  // Four corners outside: in front, behind and across; none in the hole.
  expect(solidOf(drawing, 10).edges).toHaveLength(4 * 3 * 6);
});

it('has no triangles where nothing is filled', () => {
  const line = loop([0, 0], [1, 0]);
  const forms = [{ d: line, evenOdd: false, fill: '#0000ff' }];
  const solid = solidOf({ forms, outer: line, bottom: 0, holes: false }, 10);
  expect(solid.positions).toHaveLength(0);
});

/** Each edge of a closed body is run through as often one way as the other. */
function openEdges(triangles: ReturnType<typeof trianglesOf>) {
  const runs = new Map<string, number>();
  for (const { corners } of triangles) {
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % 3]!;
      const [key, back] = [`${from}|${to}`, `${to}|${from}`];
      runs.set(key, (runs.get(key) ?? 0) + 1);
      runs.set(back, (runs.get(back) ?? 0) - 1);
    });
  }
  return [...runs.values()].filter((count) => count !== 0);
}

describe('the lines of a picture', () => {
  const line = {
    ...{ color: 'red', width: 0.2 },
    ...({ join: 'miter', cap: 'butt' } as const),
  };
  const square = box(-0.7, -0.7, 1.4, 1.4);
  const framed = (more: object, fill?: string): Drawing => ({
    forms: [
      {
        ...{ d: square, evenOdd: false, line: { ...line, ...more } },
        ...(fill === undefined ? {} : { fill }),
      },
    ],
    outer: square,
    bottom: 0.7,
    holes: fill === undefined,
  });
  const faceOf = (solid: Solid, colour: number) =>
    trianglesOf(solid)
      .filter(({ normal, fill }) => normal[2] === 1 && fill === colour)
      .reduce((sum, { area }) => sum + area, 0);

  it('lie over its fill and at the edge of the plate', () => {
    const solid = solidOf(framed({ current: true }, 'blue'), 10);
    expect(openEdges(trianglesOf(solid))).toEqual([]);
    expect(solid.colours).toEqual(['blue', 'red']);
    expect(solid.current).toEqual([false, true]);
    expect(faceOf(solid, 0)).toBeCloseTo(1.44, 2);
    expect(faceOf(solid, 1)).toBeCloseTo(2.56 - 1.44, 2);
    const walls = trianglesOf(solid).filter(({ normal }) => normal[2] === 0);
    expect(new Set(walls.map(({ fill }) => fill))).toEqual(new Set([1]));
    // The rim is round the lines: four corners, in front, behind and across.
    expect(solid.edges).toHaveLength(4 * 3 * 6);
    expect(Math.max(...solid.edges)).toBeCloseTo(0.8, 2);
    expect(solid.reach).toBeCloseTo(Math.hypot(0.8, 0.8), 2);
  });

  it('are a closed plate by themselves', () => {
    const solid = solidOf(framed({}), 10);
    expect(openEdges(trianglesOf(solid))).toEqual([]);
    expect(solid.colours).toEqual(['red']);
    expect(faceOf(solid, 0)).toBeCloseTo(2.56 - 1.44, 2);
    // A link comes to the outer edge of the line, and through the middle.
    const reach = (x: number, z: number) =>
      solidReach(solid, 0.1, new Vector3(x, 0, z).normalize());
    expect(reach(1, 0)).toBeCloseTo(0.8, 2);
    expect(reach(0, 1)).toBe(1);
  });

  it('share a plate among sizes that are close, when they are in px', () => {
    const growing = framed({});
    expect(solidOf(growing, 40)).toBe(solidOf(growing, 10));
    const fixed = framed({ width: 1.5, fixed: true });
    expect(solidOf(fixed, 11)).toBe(solidOf(fixed, 10));
    expect(solidOf(fixed, 40)).not.toBe(solidOf(fixed, 10));
    for (const size of [3, 8, 10, 14, 22, 40, 100]) {
      const width = 2 * (Math.max(...solidOf(fixed, size).edges) - 0.7) * size;
      expect(width / 1.5).toBeGreaterThan(0.75);
      expect(width / 1.5).toBeLessThan(1.25);
    }
  });

  it('take few triangles, and stay closed where many of them cross', () => {
    const lines = (d: string) =>
      solidOf(
        svgShape(
          `<svg fill="none" stroke="red" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="${d}"/></svg>`,
        ).drawing as Drawing,
        10,
      );
    const icon = lines(
      'M12 1v4M12 19v4M1 12h4M19 12h4M4.2 4.2l2.9 2.9M16.9 16.9l2.9 2.9M4.2 19.8l2.9-2.9M16.9 7.1l2.9-2.9',
    );
    expect(trianglesOf(icon).length).toBeLessThan(1500);
    const crossed = lines('M2 2C9 4 4 20 22 21M2 21C8 3 18 22 22 3M1 9L23 14Z');
    for (const solid of [icon, crossed]) {
      const triangles = trianglesOf(solid);
      expect(openEdges(triangles)).toEqual([]);
      for (const { turned, normal } of triangles) {
        expect(dot(turned, normal)).toBeGreaterThan(0);
      }
    }
  });

  it('end at a width of ten sizes, and never fall out of the plate', () => {
    const wide = solidOf(framed({ width: 1e7 }), 10);
    expect(wide.reach).toBeLessThan(16);
    const thin = solidOf(framed({ width: 1e-5 }), 10);
    expect(openEdges(trianglesOf(thin))).toEqual([]);
    expect(thin.positions.length).toBeGreaterThan(0);
  });
});

it("has the node's place at its middle, and the size of the picture", () => {
  const shape = svgShape('<svg><path d="M100 50H140V60L130 80H100Z"/></svg>');
  const { positions } = solidOf(shape.drawing as Drawing, 10);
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
  const mesh: WholeMesh = {
    corners: [100, 0, 0, 104, 0, 0, 100, 2, 0, 100, 0, 1],
    triangles: [0, 1, 2, 0, 3, 1, 0, 2, 3],
    color: 'teal',
  };

  it('keeps its proportions, is flat and has each edge once', () => {
    const solid = solidOf(mesh, 10)!;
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
      expect(solidOf(given, 10)!.colours).toEqual(['#8a8883']);
      expect(solidOf(given, 10)!.current).toEqual([true]);
    }
  });

  it('has a colour of its own for each part, and the measures of the whole', () => {
    const whole = solidOf(mesh, 10)!;
    const [first, ...rest] = [0, 3, 6].map((i) =>
      mesh.triangles.slice(i, i + 3),
    );
    const parts = [
      { triangles: first, color: 'teal' },
      { triangles: rest.flat(), color: 'red' },
    ];
    const solid = solidOf({ corners: mesh.corners, parts } as GraphMesh, 10)!;
    expect(solid.colours).toEqual(['teal', 'red']);
    expect(solid.current).toEqual([false, false]);
    expect([...solid.fills]).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 1]);
    expect(solid.positions).toEqual(whole.positions);
    expect(solid.normals).toEqual(whole.normals);
    expect(solid.edges).toEqual(whole.edges);
  });

  it('is grey in a part without a usable colour, whatever stands beside', () => {
    const { corners, triangles } = mesh;
    const parts = [undefined, 'no colour', 'var(--x)', 7].map((color) => ({
      triangles,
      color,
    }));
    const given = { corners, parts, color: 'teal' } as unknown as GraphMesh;
    const solid = solidOf(given, 10)!;
    expect(solid.colours).toEqual(Array(4).fill('#8a8883'));
    expect(solid.current).toEqual(Array(4).fill(false));
  });

  it('is made of very large numbers too', () => {
    const corners = [-1e308, 0, 0, 1e308, 0, 0, 0, 1e308, 0];
    const { positions } = solidOf({ corners, triangles: [0, 1, 2] }, 10)!;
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
    expect(solidOf({ corners, triangles } as GraphMesh, 10)).toBeNull();
  });

  const part = { triangles, color: 'teal' };
  const gap = [part];
  gap.length = 2 ** 30;
  it.each<[string, object]>([
    ['neither triangles nor parts', {}],
    ['both', { triangles, parts: [part] }],
    ['parts that are no list', { triangles, parts: null }],
    ['no part', { parts: [] }],
    ['a gap for a part', { parts: gap }],
    ['a part that is nothing', { parts: [part, null] }],
    ['a part without triangles', { parts: [part, { color: 'teal' }] }],
    ['a part with no triangle', { parts: [part, { ...part, triangles: [] }] }],
    ['a faulty part', { parts: [part, { ...part, triangles: [0, 1, 4] }] }],
  ])('cannot be used with %s', (_, content) => {
    expect(solidOf({ corners, ...content } as GraphMesh, 10)).toBeNull();
  });
});
