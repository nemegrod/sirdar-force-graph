// @vitest-environment jsdom
/** What the picture of 3D keeps for plates, with a renderer that draws nothing. */
import { InstancedMesh, Vector3 } from 'three';
import type { Scene as ThreeScene } from 'three';
import { expect, it, vi } from 'vitest';
import { createPicture } from '../../src/3d/picture.js';
import type { Body } from '../../src/3d/picture.js';
import { solidOf } from '../../src/3d/solids.js';
import { frontView } from '../../src/3d/viewpoint.js';
import type { Drawing } from '../../src/core/data/forms.js';
import { handShape } from '../helpers/graphs.js';

const drawn = vi.hoisted(() => ({ scene: null as unknown }));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    debug = {};
    setClearColor() {}
    getPixelRatio = () => 1;
    getDrawingBufferSize() {}
    setSize() {}
    render(scene: unknown) {
      drawn.scene = scene;
    }
    dispose() {}
    forceContextLoss() {}
  },
}));

it('makes, grows, colours and disposes the plates', () => {
  const tokens = {
    background: [1, 1, 1],
    ring: [0, 0, 0],
    dimmed: 0.35,
  } as const;
  const canvas = document.createElement('canvas');
  const room = { bodies: 2, cones: 0 };
  const picture = createPicture(canvas, tokens, () => {}, room);
  const solid = solidOf(handShape().drawing as Drawing);
  const body = (x: number): Body => ({
    at: new Vector3(x, 0, 0),
    radius: 18,
    square: false,
    solid,
    colour: [0, 0, 1],
    mark: null,
    dimmed: false,
    pinned: false,
  });
  const draw = (...bodies: Body[]) => {
    const middle = { x: 50, y: 50 };
    picture.draw({
      view: frontView(),
      frame: { width: 100, height: 100, middle },
      bodies,
      thickness: 4,
      cones: [],
      strips: [],
    });
    const { children } = drawn.scene as ThreeScene;
    const meshes = children.filter((one) => one instanceof InstancedMesh);
    const plates = meshes.filter(({ geometry }) =>
      geometry.hasAttribute('formColour'),
    );
    const others = meshes.filter((mesh) => !plates.includes(mesh));
    // A plate is drawn as nothing else.
    expect(others.map(({ count }) => count)).toEqual(others.map(() => 0));
    return plates;
  };

  picture.setSolids(new Map([[solid, { nodes: 1, colours: [null] }]]));
  const [first] = draw(body(0));
  expect(first!.count).toBe(1);
  expect([...first!.instanceMatrix.array].slice(0, 11)).toEqual([
    ...[18, 0, 0, 0],
    ...[0, 18, 0, 0],
    ...[0, 0, 4],
  ]);
  const disposed = vi.fn();
  first!.geometry.addEventListener('dispose', disposed);

  // More nodes than room, and a colour of its own.
  picture.setSolids(new Map([[solid, { nodes: 2, colours: [[1, 0, 0]] }]]));
  expect(disposed).toHaveBeenCalledTimes(1);
  const second = draw(body(0), body(50));
  expect(second.map(({ count }) => count)).toEqual([2]);
  const colours = second[0]!.geometry.getAttribute('formColour').array;
  expect([...colours].slice(0, 4)).toEqual([1, 0, 0, 1]);

  // For the edges, and a form without a colour, that of the node.
  const own = second[0]!.geometry.getAttribute('bodyColour').array;
  expect([...own].slice(0, 6)).toEqual([0, 0, 1, 0, 0, 1]);
  solid.fills.forEach((form, corner) => {
    expect(colours[corner * 4 + 3]).toBe(form < 0 ? 0 : 1);
  });

  second[0]!.geometry.addEventListener('dispose', disposed);
  picture.setSolids(new Map());
  expect(disposed).toHaveBeenCalledTimes(2);
  expect(draw()).toEqual([]);

  // A drawing whose forms fill nothing has a plate without triangles.
  const line = 'M0 0L1 0Z';
  const forms = [{ d: line, evenOdd: false, fill: null }];
  const empty = solidOf({ forms, outer: line, bottom: 0, holes: false });
  picture.setSolids(new Map([[empty, { nodes: 1, colours: [null] }]]));
  const [nothing] = draw({ ...body(0), solid: empty });
  expect(nothing!.geometry.getAttribute('position').count).toBe(0);
  picture.dispose();
});
