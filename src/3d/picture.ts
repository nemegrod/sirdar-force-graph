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
  Float32BufferAttribute,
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
/** From a plate or mesh back to its rim, and from there to the line of a pin. */
const RIM_GAP = 0.5;
/** Round the end of a strip, half an octagon, seen along its edge. */
const ROUND_END = [90, 135, 180, 225, 270].map((degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)] as const;
});
/** The radius of the dot of 2D, a length in space like the node's. */
const DOT_RADIUS = 1;
/** The width of the cone at its base, in space, and the sides it has. */
const CONE_WIDTH = 7;
const CONE_SIDES = 16;
/** From one stripe of the hatch of 2D to the next, and its width, in CSS px. */
const HATCH_PERIOD = 4;
const HATCH_WIDTH = 1;
/** In place of a colour that a node does not give, and never seen. */
const BLACK: Rgb = [0, 0, 0];
/** The values of the shader for a mark. */
const MARKS = { dot: 1, hatch: 2 } as const;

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
  /**
   * The plate or mesh that is drawn in place of a sphere or cube. It has colours
   * of its own, and that of the body does not count.
   */
  readonly solid: Solid | null;
  /**
   * The colour of the node, not faded, for the parts of a plate or mesh that ask
   * for it; null when there are none or the node gives none.
   */
  readonly own: Rgb | null;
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

/** The nodes that have a plate or mesh, and its colours. */
export interface SolidUse {
  readonly nodes: number;
  readonly colours: readonly Rgb[];
}

export interface Picture {
  setTokens(tokens: PictureTokens): void;
  /**
   * All plates and meshes of the graph; one that is no longer among them is
   * disposed.
   */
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

/** `normal` is an expression of the shader. */
const light = (normal: string) => `
  vec3 light = normalize(vec3(-0.4, 0.6, 0.7));
  float lit = clamp(dot(normalize(${normal}), light) / 0.7, 0.0, 1.0);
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
void main() {${light('vNormal')}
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
 * A plate or mesh, with one colour on all corners of a triangle: its own, or that
 * of the node when the solid asks for it and the node gives one. Each of the two
 * says so by a fourth number that is 0 or 1. Triangles are
 * drawn from both sides, since a mesh can be open: the light on the back of one
 * is that of a surface which faces the viewer there.
 */
const TILE_VERTEX = `
uniform vec3 backgroundColour;
uniform float dimStrength;
attribute vec4 formColour;
attribute vec4 nodeColour;
attribute vec2 bodyLook;
varying vec3 vColour;
varying vec3 vNormal;
varying vec2 vLook;
void main() {
  // Faces and edges fade alike, as the colour of a sphere does before it comes.
  vec3 seen = mix(formColour.rgb, nodeColour.rgb, formColour.a * nodeColour.a);
  vColour = bodyLook.y > 0.5
    ? mix(backgroundColour, seen, dimStrength)
    : seen;
  vLook = bodyLook;
  // The thickness of a plate has a scale of its own. It turns no normal, as each
  // lies either along it or across it.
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
void main() {${light('gl_FrontFacing ? vNormal : -vNormal')}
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

/*
 * The rim of a plate or mesh: along each of its edges a strip that faces the
 * viewer and reaches equally many px to every side, with rounded ends. All lie at
 * one depth behind the body, which covers them but for what is outside its
 * outline.
 */
const EDGE_VERTEX = `
uniform vec2 halfSize;
uniform float near;
uniform float far;
attribute vec3 other;
attribute vec2 corner;
attribute vec3 flatColour;
attribute vec2 rimLook;
varying vec3 vColour;
// The end a, or where the edge comes to the near limit when a is before it.
vec4 cut(vec4 a, vec4 b) {
  return a.w < near && b.w > near ? mix(a, b, (near - a.w) / (b.w - a.w)) : a;
}
void main() {
  vColour = flatColour;
  mat4 toClip = projectionMatrix * modelViewMatrix * instanceMatrix;
  vec4 a = toClip * vec4(position, 1.0);
  vec4 b = toClip * vec4(other, 1.0);
  if (a.w <= near && b.w <= near) {
    // Out of the picture, with all corners of the strip.
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec4 from = cut(a, b);
  vec4 to = cut(b, a);
  vec2 at = from.xy / from.w;
  vec2 way = (to.xy / to.w - at) * halfSize;
  float px = length(way);
  // Seen end on, an edge has no direction, and any will do for a dot.
  vec2 ahead = px > 0.0001 ? way / px : vec2(1.0, 0.0);
  vec2 aside = vec2(-ahead.y, ahead.x);
  vec2 off = (corner.x * ahead + corner.y * aside) * rimLook.x;
  float z = (far + near - 2.0 * far * near / min(rimLook.y, far)) / (far - near);
  gl_Position = vec4(at + off / halfSize, z, 1.0);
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
    uniforms: { backgroundColour, dimStrength },
    side: DoubleSide,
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

  /** Strips along edges, twice for each node: a pinned plate has a second rim. */
  const makeRim = (edges: Float32Array, nodes: number) => {
    const ends: number[] = [];
    const others: number[] = [];
    const corners: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < edges.length; i += 6) {
      const first = ends.length / 3;
      const [a, b] = [edges.subarray(i, i + 3), edges.subarray(i + 3, i + 6)];
      // Seen from its other end the second half goes on where the first stops.
      for (const [end, other] of [
        [a, b],
        [b, a],
      ] as const) {
        for (const corner of ROUND_END) {
          ends.push(...end);
          others.push(...other);
          corners.push(...corner);
        }
      }
      for (let k = 2; k < 2 * ROUND_END.length; k += 1) {
        index.push(first, first + k - 1, first + k);
      }
    }
    const instanced = (size: number) =>
      new InstancedBufferAttribute(
        new Float32Array(2 * nodes * size),
        size,
      ).setUsage(DynamicDrawUsage);
    const colours = instanced(3);
    const looks = instanced(2);
    const geometry = new BufferGeometry()
      .setIndex(index)
      .setAttribute('position', new Float32BufferAttribute(ends, 3))
      .setAttribute('other', new Float32BufferAttribute(others, 3))
      .setAttribute('corner', new Float32BufferAttribute(corners, 2))
      .setAttribute('flatColour', colours)
      .setAttribute('rimLook', looks);
    const mesh = instances(geometry, edgeMaterial, 2 * nodes);
    return { mesh, geometry, colours, looks };
  };

  /** One plate or mesh for all nodes that have it. */
  const makeTile = ({ positions, normals, edges }: Solid, places: number) => {
    const geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(positions, 3))
      .setAttribute('normal', new BufferAttribute(normals, 3));
    const formColours = new BufferAttribute(
      new Float32Array((positions.length / 3) * 4),
      4,
    );
    const instanced = (size: number) =>
      new InstancedBufferAttribute(
        new Float32Array(places * size),
        size,
      ).setUsage(DynamicDrawUsage);
    const looks = instanced(2);
    const nodeColours = instanced(4);
    geometry
      .setAttribute('formColour', formColours)
      .setAttribute('nodeColour', nodeColours)
      .setAttribute('bodyLook', looks);
    const mesh = instances(geometry, tileMaterial, places);
    const rim = makeRim(edges, places);
    return { mesh, geometry, formColours, nodeColours, looks, rim, places };
  };
  type Tile = ReturnType<typeof makeTile>;
  const tiles = new Map<Solid, Tile>();
  const disposeTile = (tile: Tile) => {
    for (const { mesh, geometry } of [tile, tile.rim]) {
      mesh.removeFromParent().dispose();
      geometry.dispose();
    }
  };

  const lineMaterial = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { near: { value: 1 }, far: { value: 2 } },
    // A strip has no front.
    side: DoubleSide,
  });
  const halfSize = new Vector2(1, 1);
  const edgeMaterial = new ShaderMaterial({
    vertexShader: EDGE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    // The two limits are those of the lines.
    uniforms: { ...lineMaterial.uniforms, halfSize: { value: halfSize } },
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

  /** Of a pinned node. It fades with its body. */
  const ringColour = (dimmed: boolean) =>
    dimmed
      ? dimColour(tokens.ring, tokens.background, tokens.dimmed)
      : tokens.ring;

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
      // The plain rim parts it from what lies behind.
      target.rimColours.setXYZ(
        index,
        ...(pinned ? ringColour(dimmed) : tokens.background),
      );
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

  /** A mesh has its size in every direction, which its radius says. */
  const thicknessOf = (solid: Solid, { thickness }: Scene) =>
    solid.kind === 'tile' ? thickness : 0;

  const placeTiles = (drawn: Scene) => {
    const { bodies, view, frame } = drawn;
    for (const { mesh, rim } of tiles.values()) mesh.count = rim.mesh.count = 0;
    // All plates have one axis. This is how much of it lies along the view.
    const along = Math.abs(new Vector3(0, 0, 1).applyQuaternion(view.turn).z);
    const across = Math.sqrt(Math.max(0, 1 - along * along));
    for (const { solid, at, radius, own, dimmed, pinned } of bodies) {
      const tile = solid === null ? undefined : tiles.get(solid);
      if (solid === null || tile === undefined) continue;
      const { mesh, looks, nodeColours } = tile;
      const index = mesh.count;
      mesh.count += 1;
      const isMesh = solid.kind === 'mesh';
      const thickness = thicknessOf(solid, drawn);
      matrix
        .makeScale(radius, radius, isMesh ? radius : thickness)
        .setPosition(at);
      mesh.setMatrixAt(index, matrix);
      looks.setXY(index, 0, dimmed ? 1 : 0);
      nodeColours.setXYZW(index, ...(own ?? BLACK), own === null ? 0 : 1);

      // Behind the farthest point of the plate, or of the sphere round a mesh.
      const { depth } = project(at, view, frame);
      const behind =
        depth +
        (isMesh
          ? radius
          : radius * solid.reach * across + (thickness / 2) * along);
      const { rim } = tile;
      const addRim = (width: number, colour: Rgb, gap: number) => {
        const place = rim.mesh.count;
        rim.mesh.count += 1;
        rim.mesh.setMatrixAt(place, matrix);
        rim.colours.setXYZ(place, ...colour);
        rim.looks.setXY(place, width, behind + gap);
      };
      // The mark of a pin is in place of the plain rim of a mesh, as of a sphere.
      // On a plate it lies behind that, and only its outer px is seen.
      if (!pinned || !isMesh) addRim(RIM_WIDTH, tokens.background, RIM_GAP);
      if (pinned) {
        const gap = isMesh ? RIM_GAP : 2 * RIM_GAP;
        addRim(PINNED_RIM_WIDTH, ringColour(dimmed), gap);
      }
    }
    for (const { mesh, looks, nodeColours, rim } of tiles.values()) {
      mesh.instanceMatrix.needsUpdate = true;
      looks.needsUpdate = true;
      nodeColours.needsUpdate = true;
      rim.mesh.instanceMatrix.needsUpdate = true;
      rim.colours.needsUpdate = true;
      rim.looks.needsUpdate = true;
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
          const asks = solid.current[form] ? 1 : 0;
          formColours.setXYZW(corner, ...colours[form]!, asks);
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
      camera.far = drawn.bodies.reduce((far, { at, solid, radius }) => {
        // A plate can be thicker than its node is wide; its rim lies behind.
        const reach =
          solid === null
            ? 0
            : Math.hypot(radius * solid.reach, thicknessOf(solid, drawn) / 2) +
              2 * RIM_GAP;
        const { depth } = project(at, view, frame);
        return Math.max(far, depth + Math.max(FAR_MARGIN, reach));
      }, camera.near * 2);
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

      halfSize.set(width / 2, height / 2);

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
      edgeMaterial.dispose();
      renderer.dispose();
      // Browsers allow few contexts at a time.
      renderer.forceContextLoss();
    },
  };
};
