/** Turning, panning, zooming, projection and fit, as numbers. */
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  centreView,
  eye,
  FIELD_ANGLE,
  fitView,
  frontView,
  moveInPlane,
  nearLimit,
  panBy,
  project,
  turnBy,
  zoomTo,
} from '../../src/3d/viewpoint.js';
import { DEFAULT_SETTINGS } from '../../src/core/settings.js';
import type { FitNode, Frame, Viewpoint } from '../../src/3d/viewpoint.js';

const frame: Frame = { width: 1000, height: 700, middle: { x: 500, y: 320 } };
const { zoom } = DEFAULT_SETTINGS;
const region = { width: 950, height: 560, middle: frame.middle };

/** A turned, moved and zoomed viewpoint. */
const somewhere: Viewpoint = {
  ...panBy(turnBy(frontView(), 130, -70), 40, 25),
  k: 1.7,
};
const points = [
  new Vector3(),
  new Vector3(120, -40, 30),
  new Vector3(-200, 90, -80),
];

const node = (x: number, y: number, z: number): FitNode => ({
  at: new Vector3(x, y, z),
  body: 12,
  labelWidth: 60,
  labelHeight: 16,
  loops: false,
});

const axis = (view: Viewpoint, x: number, y: number, z: number) =>
  new Vector3(x, y, z).applyQuaternion(view.turn);

describe('projection', () => {
  it('shows a unit at the turning depth as 1 px from the front', () => {
    const drawn = project(new Vector3(10, 20, 0), frontView(), frame);

    expect(drawn.x).toBeCloseTo(510);
    expect(drawn.y).toBeCloseTo(300);
    expect(drawn.scale).toBeCloseTo(1);
  });

  it('agrees with the camera that the picture sets up', () => {
    const { width, height, middle } = frame;
    const camera = new PerspectiveCamera(FIELD_ANGLE);
    camera.near = nearLimit(frame);
    camera.far = 10_000;
    camera.position.copy(eye(somewhere, frame));
    camera.quaternion.copy(somewhere.turn);
    camera.setViewOffset(
      width,
      height,
      width / 2 - middle.x,
      height / 2 - middle.y,
      width,
      height,
    );
    camera.updateMatrixWorld();

    for (const point of points) {
      const clip = point.clone().project(camera);
      const drawn = project(point, somewhere, frame);
      expect(drawn.x).toBeCloseTo(((clip.x + 1) / 2) * width, 6);
      expect(drawn.y).toBeCloseTo(((1 - clip.y) / 2) * height, 6);
    }
  });
});

describe('turn, pan and zoom', () => {
  it('turns 0.4 degrees per px, the near side with the pointer, no roll', () => {
    const turned = turnBy(frontView(), 50, 0);
    const degrees =
      (axis(turned, 0, 0, 1).angleTo(new Vector3(0, 0, 1)) * 180) / Math.PI;

    expect(degrees).toBeCloseTo(20);
    expect(axis(turned, 0, 1, 0).y).toBeCloseTo(1);
    const near = new Vector3(0, 0, 50);
    expect(project(near, turned, frame).x).toBeGreaterThan(500);
    expect(project(near, turnBy(frontView(), 0, 50), frame).y).toBeGreaterThan(
      320,
    );
  });

  it('pans the graph by the movement of the pointer', () => {
    const panned = panBy(somewhere, 60, -35);
    const before = project(somewhere.centre, somewhere, frame);
    const after = project(somewhere.centre, panned, frame);

    expect(after.x - before.x).toBeCloseTo(60);
    expect(after.y - before.y).toBeCloseTo(-35);
    expect(panned.turn).toBe(somewhere.turn);
  });

  it('zooms around the pointer and stays between 20 % and 400 %', () => {
    const at = { x: 700, y: 150 };
    // The point at the turning depth that is drawn under the pointer.
    const under = somewhere.centre
      .clone()
      .add(axis(somewhere, (700 - 500) / 1.7, -(150 - 320) / 1.7, 0));

    const zoomed = zoomTo(somewhere, 3, at, frame, zoom);

    expect(zoomed.k).toBe(3);
    expect(project(under, zoomed, frame).x).toBeCloseTo(700);
    expect(project(under, zoomed, frame).y).toBeCloseTo(150);
    expect(zoomTo(somewhere, 100, at, frame, zoom).k).toBe(4);
    const smallest = zoomTo(somewhere, 0, at, frame, zoom);
    expect(smallest.k).toBe(0.2);
    expect(zoomTo(smallest, 0.1, at, frame, zoom)).toBe(smallest);
  });
});

describe('fit and centre', () => {
  const nodes = [node(-900, -300, 40), node(700, 500, -120), node(100, 0, 200)];

  it('brings every node into the region and keeps the direction', () => {
    const fitted = fitView(somewhere, nodes, frame, region, zoom);

    expect(fitted.turn).toBe(somewhere.turn);
    expect(fitted.k).toBeGreaterThanOrEqual(0.2);
    expect(fitted.k).toBeLessThan(1.5);
    for (const { at } of nodes) {
      const { x, y } = project(at, fitted, frame);
      expect(Math.abs(x - 500)).toBeLessThan(region.width / 2);
      expect(Math.abs(y - 320)).toBeLessThan(region.height / 2);
    }
  });

  it('takes in the labels at their height', () => {
    const nodes = [node(0, 200, 0), node(0, -200, 0)];
    const high = nodes.map((each) => ({ ...each, labelHeight: 48 }));
    const scale = (of: readonly FitNode[]) =>
      fitView(frontView(), of, frame, region, zoom).k;
    expect(scale(high)).toBeLessThan(scale(nodes));
  });

  it('takes 150 % for a small graph and 20 % for one that cannot fit', () => {
    expect(fitView(somewhere, [node(0, 0, 0)], frame, region, zoom).k).toBe(
      1.5,
    );
    const wide = [node(-1e5, 0, 0), node(1e5, 0, 0)];
    expect(fitView(frontView(), wide, frame, region, zoom).k).toBe(0.2);
  });

  it('centres without a change of direction or distance', () => {
    const centred = centreView(somewhere, [node(300, 100, 0)]);

    expect(centred.turn).toBe(somewhere.turn);
    expect(centred.k).toBe(somewhere.k);
    const drawn = project(new Vector3(300, 100, 0), centred, frame);
    expect(drawn.x).toBeCloseTo(500);
    expect(drawn.y).toBeCloseTo(320);
  });
});

describe('a move in the plane that faces the viewer', () => {
  it.each([
    ['the front', frontView()],
    ['a turned direction', somewhere],
    ['another', { ...turnBy(frontView(), -300, 180), k: 0.6 }],
  ])('keeps the depth and moves by the px given, from %s', (_, view) => {
    for (const at of points) {
      const before = project(at, view, frame);
      const after = project(moveInPlane(at, 33, -21, view, frame), view, frame);

      expect(after.depth).toBeCloseTo(before.depth);
      expect(after.x).toBeCloseTo(before.x + 33);
      expect(after.y).toBeCloseTo(before.y - 21);
    }
  });
});
