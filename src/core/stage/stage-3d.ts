/*
 * The contract between the graph and a 3D stage. Types only: the 3D code is
 * loaded late by the application, and nothing here pulls it in.
 */
import type { NodeId } from '../data/graph.js';
import type { ForceGraphHandle } from '../types.js';
import type { Point } from '../view/types.js';
import type { StageCallbacks } from './stage-controller.js';
import type { StageInput } from './stage-input.js';

export interface Stage3DCallbacks extends Pick<
  StageCallbacks,
  | 'dispatch'
  | 'onNodeMenu'
  | 'onCloseMenu'
  | 'onZoomLimits'
  | 'hover'
  | 'announce'
  | 'reserved'
> {
  /** The user has used the graph; may be called at every use. */
  onUsed(this: void): void;
  /** Called at most once, never during the making; ends the 3D mode. */
  fail(this: void, error: unknown): void;
}

export interface Stage3D {
  /** Idempotent for an equal input. */
  update(input: StageInput): void;
  resize(width: number, height: number): void;
  readonly handle: Pick<
    ForceGraphHandle,
    'zoomIn' | 'zoomOut' | 'fit' | 'centreView'
  >;
  /** Pins a shown node where it stands, unless it is being moved. */
  pin(node: NodeId): void;
  /** Idempotent; the host is empty afterwards. */
  destroy(): void;
}

export type CreateStage3D = (
  /** Empty, fills the stage, and belongs to the 3D stage. */
  host: HTMLDivElement,
  input: StageInput,
  /** The places of every node of the graph, in 2D graph coordinates. */
  places: ReadonlyMap<NodeId, Point>,
  callbacks: Stage3DCallbacks,
) => Stage3D;
