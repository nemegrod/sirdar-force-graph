import type { ResolvedSettings } from '../types.js';
import { NONE_CALLED, NONE_OVER } from './limit.js';
import type { ViewState } from './types.js';

export function initialViewState({
  layout,
  labels,
  limit,
}: ResolvedSettings): ViewState {
  return {
    selection: null,
    selected: [],
    unseen: null,
    highlight: null,
    focus: null,
    hidden: new Set(),
    removed: new Set(),
    nodeLabels: labels.nodes,
    linkLabels: labels.links,
    layout: layout.kind,
    linkDistance: layout.linkDistance,
    repulsion: layout.repulsion,
    layoutCommit: 0,
    layoutReset: 0,
    pins: new Set(),
    pins3D: new Map(),
    camera: { seq: 1, kind: 'fitAndFollow' },
    notice: null,
    awaiting: null,
    limit: limit.nodes,
    over: NONE_OVER,
    called: NONE_CALLED,
    asking: null,
  };
}
