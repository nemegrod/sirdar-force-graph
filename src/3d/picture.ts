/*
 * All of WebGL: the renderer, the meshes and the shaders. Every material is a
 * small shader that writes its colour as it gets it, so no colour conversion
 * and no tone mapping of `three` comes between the data and the screen.
 */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene as ThreeScene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CONE_LENGTH, dimColour, stripTriangles } from './lines.js';
import type { Rgb, Strip } from './lines.js';
import type { Solid } from './solids.js';
import { eye, FIELD_ANGLE, nearLimit, project } from './viewpoint.js';
import type { Frame, Viewpoint } from './viewpoint.js';

/** A device with more is drawn at this pixel ratio. */
const MAX_PIXEL_RATIO = 2;
/** Behind the farthest node, so that all of each body is before the far plane. */
const FAR_MARGIN = 100;
/** How far the rim reaches beyond a body, in CSS px; a pinned one's farther. */
const RIM_WIDTH = 1;
const PINNED_RIM_WIDTH = 2;
/** The radius of the dot of 2D, a length in space like the node's. */
const DOT_RADIUS = 1;
/** The width of the cone at its base, in space, and the sides it has. */
const CONE_WIDTH = 7;
const CONE_SIDES = 16;
/** From one stripe of the hatch of 2D to the next, and its width, in CSS px. */
const HATCH_PERIOD = 4;
const HATCH_WIDTH = 1;
/** The values of the shader for a mark. */
const MARKS = { dot: 1, hatch: 2 } as const;
/** Where a form of a plate has the colour of the node. */
const NO_COLOUR: Rgb = [0, 0, 0];

export interface PictureTokens {
  readonly background: Rgb;
  /** That of the rim of a pinned node. */
  readonly ring: Rgb;
  /** What dimming leaves of a colour, from 0 to 1. */
  readonly dimmed: number;
}

export interface Body {
  readonly at: Vector3;
  /** Half the width: the radius of a sphere, half the side of a cube. */
  readonly radius: number;
  readonly square: boolean;
  /** The plate that is drawn in place of a sphere or cube. */
  readonly solid: Solid | null;
  readonly colour: Rgb;
  readonly mark: 'dot' | 'hatch' | null;
  /** Its colour is faded already; its shade is faded with it. */
  readonly dimmed: boolean;
  /** Pinned in 3D, which its rim says. */
  readonly pinned: boolean;
}

/** A filled head; `direction` is the unit vector it points in. */
export interface Cone {
  readonly tip: Vector3;
  readonly direction: Vector3;
  readonly colour: Rgb;
}

export interface Scene {
  readonly view: Viewpoint;
  readonly frame: Frame;
  readonly bodies: readonly Body[];
  /** That of the plates, in space. */
  readonly thickness: number;
  readonly cones: readonly Cone[];
  readonly strips: readonly Strip[];
}

/** How many bodies and cones a picture can draw. */
export interface Room {
  readonly bodies: number;
  readonly cones: number;
}

/** The nodes that have a plate, and the colours of its forms. */
export interface SolidUse {
  readonly nodes: number;
  /** Null: the colour of the node. */
  readonly colours: readonly (Rgb | null)[];
}

export interface Picture {
  setTokens(tokens: PictureTokens): void;
  /** All plates of the graph; one that is no longer among them is disposed. */
  setSolids(solids: ReadonlyMap<Solid, SolidUse>): void;
  /** Makes room for more; it never takes any away. */
  reserve(room: Room): void;
  resize(width: number, height: number): void;
  draw(scene: Scene): void;
  dispose(): void;
}

export type CreatePicture = (
  canvas: HTMLCanvasElement,
  tokens: PictureTokens,
  lost: (error: unknown) => void,
  /** The nodes and filled heads of the full graph: room for all of them. */
  room: Room,
) => Picture;

/*
 * The light is fixed to the viewer, from above and the left: a surface that
 * faces the viewer or the light has its own colour, none is darker than 75 %.
 * On a faded body the shade is faded as much as the colour.
 *
 * The marks are found by the place on screen, so they face the viewer and stay
 * as they are however the graph is turned: the dot round the projected middle,
 * the hatch as stripes that rise to the right.
 */
const BODY_VERTEX = `
uniform vec2 bufferSize;
attribute vec3 bodyColour;
attribute vec2 bodyLook;
varying vec3 vColour;
varying vec3 vNormal;
varying vec2 vLook;
varying vec2 vMiddle;
varying float vDotRadius;
void main() {
  vColour = bodyColour;
  vLook = bodyLook;
  // Scaled evenly, so the matrices turn a normal as they turn a place.
  vNormal = mat3(modelViewMatrix) * mat3(instanceMatrix) * normal;
  // The middle of the body in device px, and the dot's radius there.
  vec4 middle =
    projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vMiddle = (middle.xy / middle.w * 0.5 + 0.5) * bufferSize;
  vDotRadius =
    ${DOT_RADIUS.toFixed(1)} * projectionMatrix[1][1] * 0.5 * bufferSize.y / middle.w;
  gl_Position =
    projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const LIGHT = `
  vec3 light = normalize(vec3(-0.4, 0.6, 0.7));
  float lit = clamp(dot(normalize(vNormal), light) / 0.7, 0.0, 1.0);
  float shade = 0.25 * (vLook.y > 0.5 ? dimStrength : 1.0);
  vec3 colour = vColour * (1.0 - shade + shade * lit);`;

const BODY_FRAGMENT = `
uniform vec3 backgroundColour;
uniform float dimStrength;
uniform float pixelRatio;
varying vec3 vColour;
varying vec3 vNormal;
varying vec2 vLook;
varying vec2 vMiddle;
varying float vDotRadius;
void main() {${LIGHT}
  // How much of this pixel is mark, from 0 to 1, which smooths its edge.
  float mark = 0.0;
  if (vLook.x > 1.5) {
    // Across the stripes, in CSS px; y of the screen runs upward here.
    float across = (gl_FragCoord.x - gl_FragCoord.y) / (pixelRatio * sqrt(2.0));
    float away = abs(mod(across, ${HATCH_PERIOD.toFixed(1)}) - ${(HATCH_PERIOD / 2).toFixed(1)});
    mark = clamp((${(HATCH_WIDTH / 2).toFixed(1)} - away) * pixelRatio + 0.5, 0.0, 1.0);
  } else if (vLook.x > 0.5) {
    mark = clamp(vDotRadius - distance(gl_FragCoord.xy, vMiddle) + 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(mix(colour, backgroundColour, mark), 1.0);
}
`;

/*
 * A plate: a form has its own colour, or like the edges that of the node, on
 * all corners of a triangle alike.
 */
const TILE_VERTEX = `
attribute vec4 formColour;
attribute vec3 bodyColour;
attribute vec2 bodyLook;
varying vec3 vColour;
varying vec3 vNormal;
varying vec2 vLook;
void main() {
  // The last number is 1 for a colour of the form's own.
  vColour = mix(bodyColour, formColour.rgb, formColour.a);
  vLook = bodyLook;
  // The thickness has a scale of its own. It turns no normal, since each lies
  // either along it or across it.
  vNormal = mat3(modelViewMatrix) * mat3(instanceMatrix) * normal;
  gl_Position =
    projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const TILE_FRAGMENT = `
uniform float dimStrength;
varying vec3 vColour;
varying vec3 vNormal;
varying vec2 vLook;
void main() {${LIGHT}
  gl_FragColor = vec4(colour, 1.0);
}
`;

/*
 * One colour for each instance, unshaded: the filled heads, and the
 * rims, which are the backs of forms a little larger, seen round the body only.
 */
const FLAT_VERTEX = `
attribute vec3 flatColour;
varying vec3 vColour;
void main() {
  vColour = flatColour;
  gl_Position =
    projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

/*
 * A position is x and y in clip space and the depth along the view, from which
 * comes the depth that the camera of the bodies would give.
 */
const LINE_VERTEX = `
uniform float near;
uniform float far;
attribute vec3 colour;
varying vec3 vColour;
void main() {
  vColour = colour;
  float z = (far + near - 2.0 * far * near / position.z) / (far - near);
  gl_Position = vec4(position.xy, z, 1.0);
}
`;

const LINE_FRAGMENT = `
varying vec3 vColour;
void main() {
  gl_FragColor = vec4(vColour, 1.0);
}
`;

export const createPicture: CreatePicture = (
  canvas,
  firstTokens,
  lost,
  firstRoom,
) => {
  let tokens = firstTokens;
  let room = firstRoom;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  // The ground is that of the element behind the canvas.
  renderer.setClearColor(0x000000, 0);
  renderer.sortObjects = false;
  let broken = false;
  renderer.debug.onShaderError = () => {
    broken = true;
  };

  const scene = new ThreeScene();
  const camera = new PerspectiveCamera(FIELD_ANGLE);

  const backgroundColour = { value: new Vector3(...tokens.background) };
  const dimStrength = { value: tokens.dimmed };
  const bufferSize = new Vector2(1, 1);
  const bodyMaterial = new ShaderMaterial({
    vertexShader: BODY_VERTEX,
    fragmentShader: BODY_FRAGMENT,
    uniforms: {
      backgroundColour,
      dimStrength,
      bufferSize: { value: bufferSize },
      pixelRatio: { value: 1 },
    },
  });
  const tileMaterial = new ShaderMaterial({
    vertexShader: TILE_VERTEX,
    fragmentShader: TILE_FRAGMENT,
    uniforms: { dimStrength },
  });
  const rimMaterial = new ShaderMaterial({
    vertexShader: FLAT_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    side: BackSide,
  });
  const instances = (
    geometry: BufferGeometry,
    material: ShaderMaterial,
    places: number,
  ) => {
    const mesh = new InstancedMesh(geometry, material, Math.max(1, places));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    // Its bounds would be those of the first places for good.
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  /** The bodies of one form and their rims. */
  const forms = (geometry: BufferGeometry) => {
    const attribute = (name: string, size: number) => {
      const values = new InstancedBufferAttribute(
        new Float32Array(Math.max(1, room.bodies) * size),
        size,
      ).setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, values);
      return values;
    };
    const colours = attribute('bodyColour', 3);
    const looks = attribute('bodyLook', 2);
    // The rim's: the body's shader has no such attribute.
    const rimColours = attribute('flatColour', 3);
    const mesh = instances(geometry, bodyMaterial, room.bodies);
    const rim = instances(geometry, rimMaterial, room.bodies);
    return { mesh, rim, geometry, colours, looks, rimColours };
  };
  const coneMaterial = new ShaderMaterial({
    vertexShader: FLAT_VERTEX,
    fragmentShader: LINE_FRAGMENT,
  });
  const heads = () => {
    // Its point at the origin, so that a cone is placed by its tip.
    const geometry = new ConeGeometry(
      CONE_WIDTH / 2,
      CONE_LENGTH,
      CONE_SIDES,
    ).translate(0, -CONE_LENGTH / 2, 0);
    const colours = new InstancedBufferAttribute(
      new Float32Array(Math.max(1, room.cones) * 3),
      3,
    ).setUsage(DynamicDrawUsage);
    geometry.setAttribute('flatColour', colours);
    const mesh = instances(geometry, coneMaterial, room.cones);
    return { mesh, geometry, colours };
  };
  /** All that has room for a number of forms, made anew to have more. */
  const makeSolids = () => ({
    spheres: forms(new SphereGeometry(1, 32, 16)),
    cubes: forms(new BoxGeometry(1, 1, 1)),
    cones: heads(),
  });
  let solids = makeSolids();
  const disposeSolids = () => {
    const { spheres, cubes, cones } = solids;
    for (const { mesh, geometry } of [spheres, cubes, cones]) {
      mesh.removeFromParent().dispose();
      geometry.dispose();
    }
    for (const { rim } of [spheres, cubes]) rim.removeFromParent().dispose();
  };

  /** One plate for all nodes that have it. */
  const makeTile = ({ positions, normals }: Solid, places: number) => {
    const geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(positions, 3))
      .setAttribute('normal', new BufferAttribute(normals, 3));
    const formColours = new BufferAttribute(
      new Float32Array((positions.length / 3) * 4),
      4,
    );
    geometry.setAttribute('formColour', formColours);
    const attribute = (name: string, size: number) => {
      const values = new InstancedBufferAttribute(
        new Float32Array(places * size),
        size,
      ).setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, values);
      return values;
    };
    const colours = attribute('bodyColour', 3);
    const looks = attribute('bodyLook', 2);
    const mesh = instances(geometry, tileMaterial, places);
    return { mesh, geometry, formColours, colours, looks, places };
  };
  type Tile = ReturnType<typeof makeTile>;
  const tiles = new Map<Solid, Tile>();
  const disposeTile = ({ mesh, geometry }: Tile) => {
    mesh.removeFromParent().dispose();
    geometry.dispose();
  };

  const lineMaterial = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { near: { value: 1 }, far: { value: 2 } },
    // A strip has no front.
    side: DoubleSide,
  });
  const lineGeometry = (corners: number) => {
    const geometry = new BufferGeometry();
    for (const name of ['position', 'colour']) {
      geometry.setAttribute(
        name,
        new BufferAttribute(new Float32Array(corners * 3), 3).setUsage(
          DynamicDrawUsage,
        ),
      );
    }
    geometry.setDrawRange(0, 0);
    return geometry;
  };
  let capacity = 6 * 512;
  const lines = new Mesh(lineGeometry(capacity), lineMaterial);
  lines.frustumCulled = false;
  scene.add(lines);

  const onLost = () => lost('WebGL context lost');
  canvas.addEventListener('webglcontextlost', onLost);

  let size = { width: 1, height: 1 };
  const fitCanvas = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    // The stylesheet gives the canvas its size on the page.
    renderer.setSize(size.width, size.height, false);
  };

  const matrix = new Matrix4();
  const place = (
    target: ReturnType<typeof forms>,
    shapes: readonly Body[],
    /** The size of the unit form over the half width of a node. */
    factor: number,
    { view, frame }: Scene,
  ) => {
    shapes.forEach((body, index) => {
      const { at, radius, colour, mark, dimmed, pinned } = body;
      const scale = radius * factor;
      matrix.makeScale(scale, scale, scale).setPosition(at);
      target.mesh.setMatrixAt(index, matrix);
      // So many units are the width of the rim at this node's depth.
      const width = pinned ? PINNED_RIM_WIDTH : RIM_WIDTH;
      const rim = (radius + width / project(at, view, frame).scale) * factor;
      matrix.makeScale(rim, rim, rim).setPosition(at);
      target.rim.setMatrixAt(index, matrix);
      target.colours.setXYZ(index, ...colour);
      // The mark of a pin fades with its body; the plain rim parts it from
      // what lies behind.
      const ring = dimmed
        ? dimColour(tokens.ring, tokens.background, tokens.dimmed)
        : tokens.ring;
      target.rimColours.setXYZ(index, ...(pinned ? ring : tokens.background));
      target.looks.setXY(
        index,
        mark === null ? 0 : MARKS[mark],
        dimmed ? 1 : 0,
      );
    });
    for (const mesh of [target.mesh, target.rim]) {
      mesh.count = shapes.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    target.colours.needsUpdate = true;
    target.looks.needsUpdate = true;
    target.rimColours.needsUpdate = true;
  };

  const placeTiles = ({ bodies, thickness }: Scene) => {
    for (const { mesh } of tiles.values()) mesh.count = 0;
    for (const { solid, at, radius, colour, dimmed } of bodies) {
      const tile = solid === null ? undefined : tiles.get(solid);
      if (tile === undefined) continue;
      const { mesh, colours, looks } = tile;
      const index = mesh.count;
      mesh.count += 1;
      matrix.makeScale(radius, radius, thickness).setPosition(at);
      mesh.setMatrixAt(index, matrix);
      colours.setXYZ(index, ...colour);
      looks.setXY(index, 0, dimmed ? 1 : 0);
    }
    for (const { mesh, colours, looks } of tiles.values()) {
      mesh.instanceMatrix.needsUpdate = true;
      colours.needsUpdate = true;
      looks.needsUpdate = true;
    }
  };

  const up = new Vector3(0, 1, 0);
  const rotation = new Quaternion();
  const placeCones = (drawn: readonly Cone[]) => {
    const { mesh, colours } = solids.cones;
    drawn.forEach(({ tip, direction, colour }, index) => {
      rotation.setFromUnitVectors(up, direction);
      matrix.makeRotationFromQuaternion(rotation).setPosition(tip);
      mesh.setMatrixAt(index, matrix);
      colours.setXYZ(index, ...colour);
    });
    mesh.count = drawn.length;
    mesh.instanceMatrix.needsUpdate = true;
    colours.needsUpdate = true;
  };

  const placeLines = ({ strips, frame }: Scene) => {
    const { positions, colours } = stripTriangles(strips, frame);
    const corners = positions.length / 3;
    if (corners > capacity) {
      while (corners > capacity) capacity *= 2;
      lines.geometry.dispose();
      lines.geometry = lineGeometry(capacity);
    }
    for (const [name, values] of [
      ['position', positions],
      ['colour', colours],
    ] as const) {
      const attribute = lines.geometry.getAttribute(name) as BufferAttribute;
      attribute.array.set(values);
      attribute.needsUpdate = true;
    }
    lines.geometry.setDrawRange(0, corners);
  };

  return {
    setTokens(next) {
      tokens = next;
      backgroundColour.value.set(...next.background);
      dimStrength.value = next.dimmed;
    },

    setSolids(wanted) {
      for (const [solid, tile] of tiles) {
        if (wanted.has(solid)) continue;
        disposeTile(tile);
        tiles.delete(solid);
      }
      for (const [solid, { nodes, colours }] of wanted) {
        let tile = tiles.get(solid);
        if (tile === undefined || tile.places < nodes) {
          if (tile !== undefined) disposeTile(tile);
          tile = makeTile(solid, nodes);
          tiles.set(solid, tile);
        }
        const { formColours } = tile;
        solid.fills.forEach((form, corner) => {
          const own = colours[form] ?? null;
          formColours.setXYZW(corner, ...(own ?? NO_COLOUR), own ? 1 : 0);
        });
        formColours.needsUpdate = true;
      }
    },

    reserve({ bodies, cones }) {
      if (bodies <= room.bodies && cones <= room.cones) return;
      room = {
        bodies: Math.max(bodies, room.bodies),
        cones: Math.max(cones, room.cones),
      };
      disposeSolids();
      solids = makeSolids();
    },

    resize(width, height) {
      size = { width, height };
      fitCanvas();
    },

    draw(drawn) {
      const { view, frame } = drawn;
      const { width, height, middle } = frame;
      if (
        renderer.getPixelRatio() !==
        Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
      ) {
        fitCanvas();
      }

      camera.near = nearLimit(frame);
      camera.far = drawn.bodies.reduce(
        (far, { at }) =>
          Math.max(far, project(at, view, frame).depth + FAR_MARGIN),
        camera.near * 2,
      );
      camera.position.copy(eye(view, frame));
      camera.quaternion.copy(view.turn);
      // Moves the point of sight to the middle of the free region without
      // turning the camera; it also updates the projection.
      camera.setViewOffset(
        width,
        height,
        width / 2 - middle.x,
        height / 2 - middle.y,
        width,
        height,
      );
      lineMaterial.uniforms.near!.value = camera.near; // Declared above.
      lineMaterial.uniforms.far!.value = camera.far; // Declared above.

      renderer.getDrawingBufferSize(bufferSize);
      bodyMaterial.uniforms.pixelRatio!.value = renderer.getPixelRatio(); // Declared above.
      place(
        solids.spheres,
        drawn.bodies.filter(({ square, solid }) => !square && solid === null),
        1,
        drawn,
      );
      place(
        solids.cubes,
        drawn.bodies.filter(({ square }) => square),
        2,
        drawn,
      );
      placeTiles(drawn);
      placeCones(drawn.cones);
      placeLines(drawn);
      renderer.render(scene, camera);
      if (broken) throw new Error('A shader of the 3D graph did not compile.');
    },

    dispose() {
      // First, so that the loss that ends the context is not reported.
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeSolids();
      for (const tile of tiles.values()) disposeTile(tile);
      coneMaterial.dispose();
      lines.geometry.dispose();
      bodyMaterial.dispose();
      tileMaterial.dispose();
      rimMaterial.dispose();
      lineMaterial.dispose();
      renderer.dispose();
      // Browsers allow few contexts at a time.
      renderer.forceContextLoss();
    },
  };
};
