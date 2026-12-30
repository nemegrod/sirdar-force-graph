// @vitest-environment jsdom
/** What the picture of 3D keeps for plates, with a renderer that draws nothing. */
import { InstancedMesh, Vector3 } from 'three';
import type { InstancedBufferAttribute, Scene as ThreeScene } from 'three';
import { expect, it, vi } from 'vitest';
import { createPicture } from '../../src/3d/picture.js';
import type { Body } from '../../src/3d/picture.js';
import { solidOf } from '../../src/3d/solids.js';
import { frontView, project, turnBy } from '../../src/3d/viewpoint.js';
import type { Drawing } from '../../src/core/data/forms.js';
import { handMesh, handShape } from '../helpers/graphs.js';

const drawn = vi.hoisted(() => ({ scene: null as unknown, far: 0 }));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    debug = {};
    setClearColor() {}
    getPixelRatio = () => 1;
    getDrawingBufferSize() {}
    setSize() {}
    render(scene: unknown, camera: { far: number }) {
      drawn.scene = scene;
      drawn.far = camera.far;
    }
    dispose() {}
    forceContextLoss() {}
  },
}));

const FRAME = { width: 100, height: 100, middle: { x: 50, y: 50 } };

it('makes, grows, colours and disposes the plates', () => {
  const tokens = {
    background: [1, 1, 1],
    ring: [0, 0, 0],
    dimmed: 0.35,
  } as const;
  const canvas = document.createElement('canvas');
  const room = { bodies: 2, cones: 0 };
  const picture = createPicture(canvas, tokens, () => {}, room);
  const solid = solidOf(handShape().drawing as Drawing, 10);
  const body = (x: number): Body => ({
    at: new Vector3(x, 0, 0),
    radius: 18,
    square: false,
    solid,
    own: null,
    colour: [0, 0, 1],
    mark: null,
    dimmed: false,
    pinned: false,
  });
  let thickness = 4;
  let rims: InstancedMesh[] = [];
  let view = frontView();
  const draw = (...bodies: Body[]) => {
    picture.draw({
      view,
      frame: FRAME,
      bodies,
      thickness,
      cones: [],
      strips: [],
    });
    const { children } = drawn.scene as ThreeScene;
    const meshes = children.filter((one) => one instanceof InstancedMesh);
    const plates = meshes.filter(({ geometry }) =>
      geometry.hasAttribute('formColour'),
    );
    rims = meshes.filter(({ geometry }) => geometry.hasAttribute('rimLook'));
    const others = meshes.filter(
      (mesh) => !plates.includes(mesh) && !rims.includes(mesh),
    );
    // A plate is drawn as nothing else.
    expect(others.map(({ count }) => count)).toEqual(others.map(() => 0));
    return plates;
  };

  picture.setSolids(new Map([[solid, { nodes: 1, colours: [[0, 1, 0]] }]]));
  const [first] = draw(body(0));
  expect(first!.count).toBe(1);
  expect([...first!.instanceMatrix.array].slice(0, 11)).toEqual([
    ...[18, 0, 0, 0],
    ...[0, 18, 0, 0],
    ...[0, 0, 4],
  ]);
  const disposed = vi.fn();
  first!.geometry.addEventListener('dispose', disposed);
  rims[0]!.geometry.addEventListener('dispose', disposed);

  // One rim, and a second, wider one behind it for a pin; both behind the plate.
  const rimLooks = () => {
    const { geometry, count } = rims[0]!;
    const look = geometry.getAttribute('rimLook') as InstancedBufferAttribute;
    return Array.from({ length: count }, (_, i) => [
      look.getX(i),
      look.getY(i),
    ]);
  };
  const [plain] = rimLooks();
  draw({ ...body(0), pinned: true });
  expect(rimLooks()).toEqual([plain, [2, plain![1]! + 0.5]]);
  expect(plain![0]).toBe(1);
  const middle = project(new Vector3(), frontView(), FRAME).depth;
  expect(plain![1]).toBeCloseTo(middle + 2 + 0.5, 3);

  // All of a plate thicker than its node is before the far limit.
  thickness = 400;
  draw(body(0));
  expect(drawn.far).toBeGreaterThan(middle + 200);
  thickness = 4;

  // More nodes than room, and another colour.
  picture.setSolids(new Map([[solid, { nodes: 2, colours: [[1, 0, 0]] }]]));
  expect(disposed).toHaveBeenCalledTimes(2);
  const second = draw(body(0), body(50));
  expect(second.map(({ count }) => count)).toEqual([2]);
  const colours = second[0]!.geometry.getAttribute('formColour').array;
  expect([...colours].slice(0, 4)).toEqual([1, 0, 0, 0]);

  // Only the node that is not highlighted is told to fade.
  const faded = draw(body(0), { ...body(50), dimmed: true });
  const looks = faded[0]!.geometry.getAttribute('bodyLook').array;
  expect([...looks].slice(0, 4)).toEqual([0, 0, 0, 1]);

  second[0]!.geometry.addEventListener('dispose', disposed);
  rims[0]!.geometry.addEventListener('dispose', disposed);
  // A mesh has its size in every direction, and the mark of a pin in place of
  // its rim, behind the sphere round it.
  const mesh = solidOf(handMesh(), 10)!;
  picture.setSolids(new Map([[mesh, { nodes: 1, colours: [[0, 1, 0]] }]]));
  const [own] = draw({
    ...body(0),
    solid: mesh,
    own: [0, 0, 1],
    pinned: true,
  });
  // It has no colour of its own, and the node gives one; both say so.
  const valuesOf = (name: string) =>
    [...own!.geometry.getAttribute(name).array].slice(0, 4);
  expect(valuesOf('formColour')).toEqual([0, 1, 0, 1]);
  expect(valuesOf('nodeColour')).toEqual([0, 0, 1, 1]);
  expect([0, 5, 10].map((i) => own!.instanceMatrix.array[i])).toEqual([
    18, 18, 18,
  ]);
  expect(rimLooks()).toEqual([[2, expect.closeTo(middle + 18.5, 3)]]);
  draw({ ...body(0), solid: mesh });
  expect(valuesOf('nodeColour')[3]).toBe(0);
  expect(rimLooks()).toEqual([[1, expect.closeTo(middle + 18.5, 3)]]);

  // Lines reach farther out than the size of the node, and the rim lies behind.
  const wide = { ...solid, reach: 9 };
  picture.setSolids(new Map([[wide, { nodes: 1, colours: [[0, 1, 0]] }]]));
  // Half a turn is 450 px, so that this one is seen from the edge.
  view = turnBy(view, 225, 0);
  draw({ ...body(0), solid: wide });
  expect(rimLooks()).toEqual([[1, expect.closeTo(middle + 9 * 18 + 0.5, 3)]]);
  expect(drawn.far).toBeGreaterThan(middle + 9 * 18);
  picture.setSolids(new Map());
  expect(disposed).toHaveBeenCalledTimes(4);
  expect(draw()).toEqual([]);
  expect(rims).toEqual([]);

  // A drawing whose forms fill nothing has a plate without triangles.
  const line = 'M0 0L1 0Z';
  const forms = [{ d: line, evenOdd: false, fill: 'red' }];
  const empty = solidOf({ forms, outer: line, bottom: 0, holes: false }, 10);
  picture.setSolids(new Map([[empty, { nodes: 1, colours: [[0, 1, 0]] }]]));
  const [nothing] = draw({ ...body(0), solid: empty });
  expect(nothing!.geometry.getAttribute('position').count).toBe(0);
  picture.dispose();
});
