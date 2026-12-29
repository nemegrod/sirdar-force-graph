import type { CreateStage3D } from '../core/stage/stage-3d.js';
import type { Graph3DModule } from '../core/types.js';
import { Stage3DController } from './controller-3d.js';
import { createPicture } from './picture.js';

const create: CreateStage3D = (host, input, places, callbacks) =>
  new Stage3DController(host, input, places, callbacks, createPicture);

/**
 * Declared as the core declares it to applications, so that they need no types
 * of the libraries behind it.
 *
 * @internal
 */
export const createStage3D: Graph3DModule['createStage3D'] = create;
