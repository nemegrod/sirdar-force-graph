import { describe, expect, it } from 'vitest';
import {
  centreCamera as centre,
  fitCamera as fit,
  freeRegion,
  pinchCamera,
  zoomCamera as zoom,
  type Boxed,
  type Camera,
  type Size,
} from '../../src/core/stage/camera.js';
import { DEFAULT_SETTINGS } from '../../src/core/settings.js';

const size = { width: 1000, height: 700 };
const none = { width: 0, height: 0 };
const range = DEFAULT_SETTINGS.zoom;
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The free region below what ends at `top`, 12 px of margin included, and above
 * a part of 88 px.
 */
const region = (stage: Size, top: number) =>
  freeRegion(stage, noInsets, { ...noInsets, top: top - 12, bottom: 88 });
const fitCamera = (nodes: Boxed[], stage: Size, top: number) =>
  fit(nodes, region(stage, top), range);
const centreCamera = (
  camera: Camera,
  nodes: Boxed[],
  stage: Size,
  top: number,
) => centre(camera, nodes, region(stage, top));
const zoomCamera = (camera: Camera, factor: number, stage: Size) =>
  zoom(camera, factor, stage, range);
const start: Camera = { x: 10, y: 20, k: 1 };

/** A node whose box reaches equally far to every side. */
const boxed = (x: number, y: number, reach: number) => ({
  x,
  y,
  extent: { left: reach, right: reach, top: reach, bottom: reach },
});

const finite = ({ x, y, k }: Camera) => [x, y, k].every(Number.isFinite);

describe('camera', () => {
  it('holds the zoom within 0.2 and 4', () => {
    expect(zoomCamera(start, 1000, size).k).toBe(4);
    expect(zoomCamera(start, 1 / 1000, size).k).toBe(0.2);
    expect(zoomCamera({ ...start, k: 4 }, 1.25, size).k).toBe(4);
    expect(zoomCamera({ ...start, k: 0.2 }, 1 / 1.25, size).k).toBe(0.2);
  });

  it('takes its range from the settings', () => {
    const own = { min: 0.5, max: 2, maxFit: 0.75 };
    const one = [boxed(0, 0, 10)];

    expect(zoom(start, 1000, size, own).k).toBe(2);
    expect(zoom(start, 1 / 1000, size, own).k).toBe(0.5);
    expect(fit(one, region(size, 12), own)?.k).toBe(0.75);
    const wide = [boxed(-9000, 0, 10), boxed(9000, 0, 10)];
    expect(fit(wide, region(size, 12), own)?.k).toBe(0.5);
  });

  it('keeps clear of the insets and of what is reserved inside them', () => {
    const bare = freeRegion(size, noInsets, noInsets);
    expect(bare).toEqual({
      width: 1000 - 48,
      height: 700 - 12 - 24,
      middle: { x: 500, y: 12 + 664 / 2 },
    });
    const insets = { top: 50, right: 100, bottom: 40, left: 20 };
    const reserved = { top: 30, right: 0, bottom: 66, left: 10 };
    const both = freeRegion(size, insets, reserved);
    expect(both.width).toBe(1000 - (20 + 10 + 24) - (100 + 24));
    expect(both.height).toBe(700 - (50 + 30 + 12) - (40 + 66));
    expect(both.middle.x).toBe(54 + both.width / 2);
    expect(both.middle.y).toBe(92 + both.height / 2);
  });

  it('zooms around the middle of the stage', () => {
    const next = zoomCamera(start, 1.25, size);

    expect(next.k).toBe(1.25);
    // The graph point in the middle stays there.
    expect(next.x + next.k * (500 - start.x)).toBeCloseTo(500);
    expect(next.y + next.k * (350 - start.y)).toBeCloseTo(350);
  });

  it('keeps the point under the fingers, also at both limits', () => {
    const from = { x: 200, y: 300 };
    const to = { x: 260, y: 280 };
    for (const [factor, k] of [
      [1.5, 1.5],
      [100, 4],
      [0.001, 0.2],
    ] as const) {
      const next = pinchCamera(start, from, to, factor, range);
      expect(next.k).toBe(k);
      expect(next.x + k * (from.x - start.x)).toBeCloseTo(to.x);
      expect(next.y + k * (from.y - start.y)).toBeCloseTo(to.y);
    }
  });

  it('keeps the biggest node inside the free region, to its edge', () => {
    // A wide graph, so that the width bounds the zoom; the biggest is leftmost.
    const nodes = [boxed(-600, 0, 12), boxed(600, 0, 6)];

    const { x, k } = fitCamera(nodes, size, 100)!;

    // The box of each node ends at the edge of the free region.
    expect(x + k * (-600 - 12)).toBeCloseTo(24);
    expect(x + k * (600 + 6)).toBeCloseTo(976);
  });

  it('keeps 88 px free at the bottom, to the edge of the lowest box', () => {
    // A tall graph, so that the height bounds the zoom.
    const nodes = [boxed(0, -600, 38), boxed(0, 600, 38)];

    const { y, k } = fitCamera(nodes, size, 100)!;

    expect(y + k * (-600 - 38)).toBeCloseTo(100);
    expect(y + k * (600 + 38)).toBeCloseTo(700 - 88);
  });

  it('fits and centres the points in the free region', () => {
    const points = [boxed(-100, -50, 8), boxed(300, 150, 8)];
    // Free region with a top inset of 100: x 24..976, y 100..612 (88 px at the bottom).
    const fitted = fitCamera(points, size, 100)!;
    const centred = centreCamera({ x: 0, y: 0, k: 3 }, points, size, 100)!;

    for (const camera of [fitted, centred]) {
      expect(camera.x + camera.k * 100).toBeCloseTo(500);
      expect(camera.y + camera.k * 50).toBeCloseTo(356);
    }
    for (const { x, y } of points) {
      expect(fitted.x + fitted.k * x).toBeGreaterThan(24);
      expect(fitted.x + fitted.k * x).toBeLessThan(976);
      expect(fitted.y + fitted.k * y).toBeGreaterThan(100);
      expect(fitted.y + fitted.k * y).toBeLessThan(612);
    }
    expect(centred.k).toBe(3);
  });

  it('fits below a higher toolbar, and stays finite under any', () => {
    const points = [boxed(-100, -50, 8), boxed(300, 150, 8)];
    const middle = (inset: number) => {
      const fitted = fitCamera(points, size, inset)!;
      expect(finite(fitted)).toBe(true);
      return fitted.y + fitted.k * 50;
    };

    // One row, the focus row, and one higher than the stage.
    expect(middle(72)).toBeLessThan(middle(116));
    middle(900);
    expect(finite(centreCamera(start, points, size, 900)!)).toBe(true);
  });

  it('gives no camera for an empty graph', () => {
    expect(fitCamera([], size, 0)).toBeNull();
    expect(centreCamera(start, [], size, 0)).toBeNull();
  });

  it.each([
    ['one node', size],
    ['one node on a stage of no size', none],
  ])('gives finite transforms for %s', (_, stage) => {
    const one = [boxed(7, -3, 12)];
    const fitted = fitCamera(one, stage, 12)!;

    expect(finite(fitted)).toBe(true);
    expect(fitted.k).toBeGreaterThanOrEqual(0.2);
    expect(fitted.k).toBeLessThanOrEqual(1.5);
    expect(finite(centreCamera(start, one, stage, 12)!)).toBe(true);
    expect(finite(zoomCamera(start, 1.25, stage))).toBe(true);
  });
});
