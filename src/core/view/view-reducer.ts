import type { Filter, Graph, NodeId } from '../data/graph.js';
import { isLayout } from '../settings.js';
import type { ResolvedSettings, SliderRange } from '../types.js';
import { companionsOf, leftAlone } from './companions.js';
import { hiddenInView, hiddenReasonsOf, isShown } from './hidden-reasons.js';
import type {
  FocusState,
  Point3D,
  ShownBy,
  StartingValues,
  ViewAction,
  ViewState,
} from './types.js';

/**
 * Applies one action. An action that names an unknown node, or whose
 * precondition is not met, returns the same state object; any other keeps the
 * object of each part whose content it does not alter.
 */
export function viewReducer(
  graph: Graph,
  filter: Filter,
  settings: ResolvedSettings,
  state: ViewState,
  action: ViewAction,
): ViewState {
  if ('node' in action && !graph.nodes.has(action.node)) return state;
  if ('value' in action && !Number.isFinite(action.value)) return state;
  return keepSame(
    state,
    new Reduction(graph, filter, settings).apply(state, action),
  );
}

/** The rules, with what they are judged by. */
class Reduction {
  private readonly graph: Graph;
  private readonly filter: Filter;
  private readonly settings: ResolvedSettings;

  constructor(graph: Graph, filter: Filter, settings: ResolvedSettings) {
    this.graph = graph;
    this.filter = filter;
    this.settings = settings;
  }

  apply(state: ViewState, action: ViewAction): ViewState {
    const { sliders, layout } = this.settings;
    switch (action.type) {
      case 'selectNode':
        return {
          ...state,
          selection: action.node,
          awaiting:
            state.awaiting?.node === action.node ? state.awaiting : null,
        };
      case 'clearSelection':
        return { ...state, selection: null };
      case 'highlightNode':
        return { ...state, highlight: action.node };
      case 'centreNode':
        return this.shows(state, action.node)
          ? centreOn(state, action.node)
          : state;

      case 'focusNode':
        return this.focus(state, action.node);
      case 'expandNode':
        return this.expand(state, action.node);
      case 'collapseNode':
        return this.collapse(state, action.node);
      case 'hideNode':
        if (!this.shows(state, action.node)) return state;
        return {
          ...hide(state, [...this.companions(state, action.node), action.node]),
          notice: null,
        };
      case 'removeNode':
        return this.remove(state, action.node);
      case 'showFullGraph':
        return this.endFocus({ ...state, awaiting: null }, null);
      case 'bringAllBack':
        return bringAllBack(state);

      case 'setNodeLabels':
        return { ...state, nodeLabels: action.on };
      case 'setLinkLabels':
        return { ...state, linkLabels: action.on };

      case 'clearHighlight':
        return { ...state, highlight: null, awaiting: null };
      case 'revealNode':
        return this.reveal(state, action.node, action.focus);

      case 'setLayout':
        return setLayout(state, action.layout);
      case 'resetLayout':
        return {
          ...state,
          linkDistance: layout.linkDistance,
          repulsion: layout.repulsion,
          pins: new Set(),
          layoutReset: state.layoutReset + 1,
          camera: { seq: state.camera.seq + 1, kind: 'fitAndFollow' },
        };
      case 'setLinkDistance':
        return {
          ...state,
          linkDistance: toStep(action.value, sliders.linkDistance),
          layoutCommit: state.layoutCommit + (action.final ? 1 : 0),
        };
      case 'setRepulsion':
        return {
          ...state,
          repulsion: toStep(action.value, sliders.repulsion),
          layoutCommit: state.layoutCommit + (action.final ? 1 : 0),
        };

      case 'pinNode':
        return { ...state, pins: new Set(state.pins).add(action.node) };
      case 'unpinNode':
        return { ...state, pins: without(state.pins, [action.node]) };
      case 'unpinAll':
        return { ...state, pins: new Set() };

      // The pins of 3D are a set of their own: no action touches both.
      case 'pinNode3D':
        return {
          ...state,
          pins3D: new Map(state.pins3D).set(action.node, action.at),
        };
      case 'unpinNode3D': {
        const pins3D = new Map(state.pins3D);
        pins3D.delete(action.node);
        return { ...state, pins3D };
      }
      case 'unpinAll3D':
        return { ...state, pins3D: new Map() };

      case 'stageEscape':
        if (state.highlight !== null) {
          return { ...state, highlight: null, awaiting: null };
        }
        if (state.focus !== null) {
          return this.endFocus({ ...state, awaiting: null }, null);
        }
        return { ...state, selection: null };

      case 'dismissNotice':
        return state.notice?.seq === action.seq
          ? { ...state, notice: null }
          : state;

      case 'filterChanged':
        return this.letIn(state, action.committedSeq);
      case 'dataChanged':
        return this.dropGone(state);
      case 'settingsChanged':
        return startAnew(state, action.changed);
    }
  }

  private by({ focus, hidden, removed }: ViewState): ShownBy {
    return { focus, hidden, removed, filter: this.filter };
  }

  private shows(state: ViewState, node: NodeId): boolean {
    return isShown(this.graph, this.by(state), node);
  }

  private companions(state: ViewState, node: NodeId): readonly NodeId[] {
    return companionsOf(this.graph, this.by(state), node);
  }

  private neighbours(id: NodeId): readonly NodeId[] {
    return [...(this.graph.neighbours.get(id) ?? [])];
  }

  /** Also for a node that is hidden or outside the present focus. */
  private focus(state: ViewState, root: NodeId): ViewState {
    if (state.removed.has(root) || this.filter.nodes.has(root)) return state;
    const neighbours = this.neighbours(root);
    return {
      ...state,
      focus: {
        root,
        members: new Set([root, ...neighbours]),
        broughtInBy: new Map(neighbours.map((id) => [id, root])),
        hidden: new Set(),
        removed: state.focus?.removed ?? new Set(),
      },
      camera: { seq: state.camera.seq + 1, kind: 'fitAndFollow' },
      awaiting: null,
    };
  }

  private expand(state: ViewState, node: NodeId): ViewState {
    if (!this.shows(state, node)) return state;

    const neighbours = this.neighbours(node);
    const joined =
      state.focus === null
        ? state
        : { ...state, focus: join(state.focus, neighbours, node) };
    const next = withHidden(joined, without(hiddenInView(joined), neighbours));

    // A notice only when nothing new is shown. An expansion that shows some and
    // not all gets none: the counts that are always in view cover the others.
    const away = neighbours.filter((id) => !this.shows(next, id));
    const awayBefore = neighbours.filter((id) => !this.shows(state, id));
    if (away.length < awayBefore.length) return { ...next, notice: null };
    return {
      ...next,
      notice: { seq: nextNotice(state), kind: 'expanded', away: away.length },
    };
  }

  private collapse(state: ViewState, node: NodeId): ViewState {
    if (!this.shows(state, node)) return state;
    const companions = this.companions(state, node);
    return companions.length === 0
      ? {
          ...state,
          notice: { seq: nextNotice(state), kind: 'nothingToCollapse' },
        }
      : { ...hide(state, companions), notice: null };
  }

  private remove(state: ViewState, node: NodeId): ViewState {
    if (!this.shows(state, node)) return state;
    const next = hide(state, this.companions(state, node));
    return {
      ...next,
      removed: new Set(next.removed).add(node),
      focus: next.focus && {
        ...next.focus,
        removed: new Set(next.focus.removed).add(node),
      },
      notice: null,
    };
  }

  /**
   * Returns to the full graph. What was hidden in the focus ends with it; what
   * was removed stays away, and takes along the neighbours it leaves without a
   * link.
   */
  private endFocus(state: ViewState, thenCentre: NodeId | null): ViewState {
    if (state.focus === null) return state;
    const full = { ...state, focus: null };
    return {
      ...hide(full, leftAlone(this.graph, this.by(full), state.focus.removed)),
      camera: { seq: state.camera.seq + 1, kind: 'restore', thenCentre },
    };
  }

  /**
   * Undoes what hides the node, and nothing more. A removed node stays away.
   * What the application's filter keeps away waits until that lets it in.
   */
  private reveal(state: ViewState, id: NodeId, focus: boolean): ViewState {
    const node = this.graph.nodes.get(id);
    if (node === undefined) return state;
    const reasons = hiddenReasonsOf(node, this.by(state));
    if (reasons.includes('removed')) return state;

    const filtered = reasons.includes('filtered');
    if (focus && !filtered) {
      return this.focus({ ...state, hidden: without(state.hidden, [id]) }, id);
    }
    const awaiting = filtered ? { node: id, focus } : null;
    let next: ViewState = { ...state, awaiting };
    if (reasons.includes('notInFocus')) {
      next = this.endFocus(next, filtered ? null : id);
    } else if (!filtered) {
      next = centreOn(next, id);
    }
    // Last, because the full graph has hidden nodes of its own.
    return withHidden(next, without(hiddenInView(next), [id]));
  }

  /** The node that "Show it" waits for is shown when the filter allows it. */
  private letIn(state: ViewState, committedSeq: number): ViewState {
    const { awaiting, camera } = state;
    if (awaiting === null || this.filter.nodes.has(awaiting.node)) return state;
    const next = { ...state, awaiting: null };
    if (awaiting.focus) return this.focus(next, awaiting.node);
    if (!this.shows(next, awaiting.node)) return next;
    // One movement for both, when the return has not been drawn yet.
    return camera.kind === 'restore' && camera.seq > committedSeq
      ? { ...next, camera: { ...camera, thenCentre: awaiting.node } }
      : centreOn(next, awaiting.node);
  }

  private dropGone(state: ViewState): ViewState {
    const has = (id: NodeId) => this.graph.nodes.has(id);
    const kept = (ids: ReadonlySet<NodeId>) => new Set([...ids].filter(has));
    const orNull = (id: NodeId | null) => (id !== null && has(id) ? id : null);
    const { focus, awaiting } = state;
    const next: ViewState = {
      ...state,
      selection: orNull(state.selection),
      highlight: orNull(state.highlight),
      hidden: kept(state.hidden),
      removed: kept(state.removed),
      pins: kept(state.pins),
      pins3D: new Map([...state.pins3D].filter(([id]) => has(id))),
      awaiting: awaiting !== null && has(awaiting.node) ? awaiting : null,
      focus: focus && {
        root: focus.root,
        members: kept(focus.members),
        broughtInBy: new Map(
          [...focus.broughtInBy].filter(([id, by]) => has(id) && has(by)),
        ),
        hidden: kept(focus.hidden),
        removed: kept(focus.removed),
      },
    };
    return focus === null || has(focus.root) ? next : this.endFocus(next, null);
  }
}

function setLayout(state: ViewState, layout: ViewState['layout']): ViewState {
  if (layout === state.layout || !isLayout(layout)) return state;
  return {
    ...state,
    layout,
    pins: new Set(),
    camera: { seq: state.camera.seq + 1, kind: 'fitAndFollow' },
  };
}

/** Takes over new starting values, which are in range already. */
function startAnew(state: ViewState, changed: StartingValues): ViewState {
  const { layout, ...values } = changed;
  const slid =
    values.linkDistance !== undefined || values.repulsion !== undefined;
  return setLayout(
    {
      ...state,
      ...values,
      layoutCommit: state.layoutCommit + (slid ? 1 : 0),
    },
    layout ?? state.layout,
  );
}

/** Hides the nodes in the view in question: the focus, else the full graph. */
function hide(state: ViewState, nodes: readonly NodeId[]): ViewState {
  return withHidden(state, new Set([...hiddenInView(state), ...nodes]));
}

function withHidden(state: ViewState, hidden: ReadonlySet<NodeId>): ViewState {
  return state.focus === null
    ? { ...state, hidden }
    : { ...state, focus: { ...state.focus, hidden } };
}

function without(
  set: ReadonlySet<NodeId>,
  nodes: readonly NodeId[],
): ReadonlySet<NodeId> {
  const rest = new Set(set);
  for (const id of nodes) rest.delete(id);
  return rest;
}

function nextNotice({ notice }: ViewState): number {
  return (notice?.seq ?? 0) + 1;
}

/** Shows every hidden and removed node; the focus stays. */
function bringAllBack(state: ViewState): ViewState {
  const { focus } = state;
  return {
    ...state,
    hidden: new Set(),
    removed: new Set(),
    focus: focus && { ...focus, hidden: new Set(), removed: new Set() },
    notice: null,
    awaiting: null,
  };
}

/** Makes members of those that are none yet. */
function join(
  focus: FocusState,
  nodes: readonly NodeId[],
  by: NodeId,
): FocusState {
  const { members, broughtInBy } = focus;
  const joining = nodes.filter((id) => !members.has(id));
  return {
    ...focus,
    members: new Set([...members, ...joining]),
    broughtInBy: new Map([
      ...broughtInBy,
      ...joining.map((id) => [id, by] as const),
    ]),
  };
}

function centreOn(state: ViewState, node: NodeId): ViewState {
  return {
    ...state,
    camera: { seq: state.camera.seq + 1, kind: 'centre', node },
  };
}

function toStep(value: number, { min, max, step }: SliderRange): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Math.min(max, min + Math.round((clamped - min) / step) * step);
}

/** Puts the objects of `before` in place of equal ones, up to the whole. */
function keepSame(before: ViewState, after: ViewState): ViewState {
  if (after === before) return before;
  return orSame(before, {
    ...after,
    hidden: sameSet(before.hidden, after.hidden),
    removed: sameSet(before.removed, after.removed),
    pins: sameSet(before.pins, after.pins),
    pins3D: sameMap(before.pins3D, after.pins3D, samePoint),
    focus:
      before.focus === null || after.focus === null
        ? after.focus
        : orSame(before.focus, {
            root: after.focus.root,
            members: sameSet(before.focus.members, after.focus.members),
            broughtInBy: sameMap(
              before.focus.broughtInBy,
              after.focus.broughtInBy,
              Object.is,
            ),
            hidden: sameSet(before.focus.hidden, after.focus.hidden),
            removed: sameSet(before.focus.removed, after.focus.removed),
          }),
    awaiting:
      before.awaiting === null || after.awaiting === null
        ? after.awaiting
        : orSame(before.awaiting, after.awaiting),
  });
}

function orSame<T extends object>(before: T, after: T): T {
  const keys = Object.keys(after) as (keyof T)[];
  return keys.every((key) => Object.is(before[key], after[key]))
    ? before
    : after;
}

function sameSet<T>(before: ReadonlySet<T>, after: ReadonlySet<T>) {
  return before.size === after.size && [...after].every((id) => before.has(id))
    ? before
    : after;
}

function sameMap<K, V>(
  before: ReadonlyMap<K, V>,
  after: ReadonlyMap<K, V>,
  same: (a: V, b: V) => boolean,
): ReadonlyMap<K, V> {
  return before.size === after.size &&
    [...after].every(([key, value]) => {
      const old = before.get(key);
      return old !== undefined && same(old, value);
    })
    ? before
    : after;
}

function samePoint(a: Point3D, b: Point3D): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}
