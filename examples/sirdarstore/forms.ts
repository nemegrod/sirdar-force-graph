import { svgShape } from 'sirdar-force-graph';
import type { GraphMesh } from 'sirdar-force-graph';

/**
 * A graph store, drawn for this example, with its colours in it: the `color` of
 * a node does not colour a picture. Made once, here, and shared by all stores; in
 * 3D it becomes a tile.
 */
export const storePicture = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <path fill="#3e6fa3" fill-rule="evenodd" d="M6 14H34L42 4H58V26L46 34L58 42V60H18L6 48Z M14 30a8 8 0 1 0 16 0a8 8 0 1 0-16 0Z"/>
    <path fill="#f2c14e" d="M28 44H48V52H28Z"/>
  </svg>`);

/**
 * An upright crystal of eight triangles, for 3D. It has a colour of its own; the
 * `color` of a node does not colour a mesh.
 */
export const crystal: GraphMesh = {
  // prettier-ignore
  corners: [
    2, 0, 0,
    -2, 0, 0,
    0, 3, 0,
    0, -3, 0,
    0, 0, 2,
    0, 0, -2,
  ],
  // The corners of each run counterclockwise, seen from outside.
  // prettier-ignore
  triangles: [
    4, 0, 2,
    0, 5, 2,
    5, 1, 2,
    1, 4, 2,
    0, 4, 3,
    5, 0, 3,
    1, 5, 3,
    4, 1, 3,
  ],
  color: '#4e8a57',
};
