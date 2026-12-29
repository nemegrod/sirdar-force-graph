/**
 * Stand-ins for the two things of the 3D graph that jsdom cannot give:
 * a 3D stage that records what the graph hands it, and a picture that records
 * the scenes of the real 3D stage in place of WebGL.
 */
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { Stage3DController } from '../../src/3d/controller-3d.js';
import { pick } from '../../src/3d/pick.js';
import type {
  Picture,
  PictureTokens,
  Room,
  Scene,
  SolidUse,
} from '../../src/3d/picture.js';
import type { Solid } from '../../src/3d/solids.js';
import { project } from '../../src/3d/viewpoint.js';
import type { NodeId } from '../../src/core/data/graph.js';
import type { Load3D } from '../../src/core/index.js';
import type {
  CreateStage3D,
  Stage3DCallbacks,
} from '../../src/core/stage/stage-3d.js';
import type { StageInput } from '../../src/core/stage/stage-input.js';
import type { Point } from '../../src/core/view/types.js';

/**
 * Past the next animation frame. In steps, since jsdom is slow to compute a
 * style and holds up the timers meanwhile.
 */
export async function frame(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await act(() => new Promise((done) => setTimeout(done, 20)));
  }
}

/** Makes the browser offer WebGL 2, or not. Undone by `restoreAllMocks`. */
export function offerWebGL2(offered = true) {
  const context = { getExtension: () => null };
  return vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(((kind: string) =>
      offered && kind === 'webgl2' ? context : null) as never);
}

type Command = ReturnType<typeof vi.fn<() => void>>;

export interface FakeStage {
  readonly host: HTMLDivElement;
  readonly places: ReadonlyMap<NodeId, Point>;
  readonly callbacks: Stage3DCallbacks;
  readonly inputs: StageInput[];
  readonly handle: Record<'zoomIn' | 'zoomOut' | 'fit' | 'centreView', Command>;
  /** The nodes that were asked to be pinned. */
  readonly pinned: NodeId[];
  destroyed: boolean;
}

/** A `load3D` whose stages are fakes. */
export function fakeGraph3D() {
  const stages: FakeStage[] = [];
  const createStage3D: CreateStage3D = (host, _input, places, callbacks) => {
    const stage: FakeStage = {
      host,
      places,
      callbacks,
      inputs: [],
      handle: {
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
        fit: vi.fn(),
        centreView: vi.fn(),
      },
      pinned: [],
      destroyed: false,
    };
    stages.push(stage);
    // As the real one: focusable, so that focus can be on it.
    host.tabIndex = 0;
    return {
      update: (input) => void stage.inputs.push(input),
      resize: () => {},
      handle: stage.handle,
      pin: (node) => void stage.pinned.push(node),
      destroy: () => {
        stage.destroyed = true;
        host.removeAttribute('tabindex');
      },
    };
  };
  const module = { createStage3D };
  const load3D = vi.fn<Load3D>(() => Promise.resolve(module));
  return { load3D, stages, module };
}

/** A load that a test ends when it wants to. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

export interface FakePicture {
  readonly scenes: Scene[];
  readonly rooms: Room[];
  readonly tokens: PictureTokens[];
  /** The plates, for each time they were handed over. */
  readonly solids: ReadonlyMap<Solid, SolidUse>[];
  disposed: boolean;
  /** Reports the drawing as lost, as the canvas would. */
  lose(error: unknown): void;
}

/** A `load3D` with the real 3D stage, drawing into records. */
export function recordedGraph3D() {
  const pictures: FakePicture[] = [];
  const createStage3D: CreateStage3D = (host, input, places, callbacks) =>
    new Stage3DController(
      host,
      input,
      places,
      callbacks,
      (_canvas, tokens, lose, room): Picture => {
        const picture: FakePicture = {
          scenes: [],
          rooms: [room],
          tokens: [tokens],
          solids: [],
          disposed: false,
          lose,
        };
        pictures.push(picture);
        return {
          setTokens: (next) => void picture.tokens.push(next),
          setSolids: (next) => void picture.solids.push(next),
          reserve: (next) => void picture.rooms.push(next),
          resize: () => {},
          draw: (scene) => void picture.scenes.push(scene),
          dispose: () => void (picture.disposed = true),
        };
      },
    );
  const load3D: Load3D = () => Promise.resolve({ createStage3D });
  return { load3D, pictures };
}

/**
 * A point of the stage at which the node with this place in the last recorded
 * scene is the one hit: its middle, else near it, since a nearer body may cover
 * the middle. jsdom puts the stage at the origin of the window.
 */
export function pointOnBody(
  picture: FakePicture,
  index: number,
): { clientX: number; clientY: number } {
  const { bodies, view, frame } = picture.scenes.at(-1)!;
  const nodes = bodies.map(({ at, radius, square }, i) => ({
    id: String(i),
    at,
    radius,
    square,
  }));
  const body = bodies[index]!;
  const centre = project(body.at, view, frame);
  for (let out = 0; out <= body.radius * centre.scale + 10; out += 1) {
    for (let turn = 0; turn < 16; turn += 1) {
      const angle = (turn * Math.PI) / 8;
      const x = centre.x + out * Math.cos(angle);
      const y = centre.y + out * Math.sin(angle);
      const hit = pick({ x, y }, { nodes, links: [], view, frame });
      if (hit?.kind === 'node' && hit.node === String(index)) {
        return { clientX: x, clientY: y };
      }
    }
  }
  throw new Error('the node is covered');
}
