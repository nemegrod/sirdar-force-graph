import type { Filter, Graph, NodeId } from '../data/graph.js';
import { isLayout } from '../settings.js';
import { stepOf, valueAt } from '../slider-steps.js';
import type {
  ExpansionAnswer,
  ResolvedSettings,
  SliderRange,
} from '../types.js';
import { companionsOf, leftAlone } from './companions.js';
import { hiddenInView, hiddenReasonsOf, isShown } from './hidden-reasons.js';
import {
  decideOver,
  exchange,
  NONE_CALLED,
  NONE_OVER,
  planExpansion,
} from './limit.js';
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
  // Any other action on the view answers a question that waits with "cancel".
  const leavesQuestion =
    action.type === 'dismissNotice' ||
    action.type === 'expandNode' ||
    action.type === 'answerExpansion' ||
    action.type === 'updated';
  const start =
    state.asking === null || leavesQuestion
      ? state
      : { ...state, asking: null };
  const rules = new Reduction(graph, filter, settings);
  return keepSame(state, rules.judge(rules.apply(start, action), action));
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
    const { sliders } = this.settings;
    switch (action.type) {
      case 'selectNode':
        return {
          ...choose(state, [action.node]),
          awaiting:
            state.awaiting?.node === action.node ? state.awaiting : null,
        };
      case 'toggleNode':
        return this.toggle(state, action.node);
      case 'selectNodes': {
        const nodes = [...new Set(action.nodes)].filter((id) =>
          this.shows(state, id),
        );
        return this.selectAll(state, nodes, nodes.length);
      }
      case 'clearSelection':
        return choose(state, []);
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
      case 'answerExpansion':
        return this.answer(state, action.answer);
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
        return this.decide(bringAllBack(state));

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
          linkDistance: sliders.linkDistance.normal,
          repulsion: sliders.repulsion.normal,
          textSize: null,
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
      // Not part of the layout: nothing is arranged for it.
      case 'setTextSize':
        return { ...state, textSize: toStep(action.value, sliders.textSize) };
      case 'setLimit': {
        const { value } = action;
        return state.limit === null ||
          state.limit === value ||
          !Number.isInteger(value) ||
          value < 1
          ? state
          : this.decide({ ...state, limit: value });
      }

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
        return choose(state, []);

      case 'dismissNotice':
        return state.notice?.seq === action.seq
          ? { ...state, notice: null }
          : state;

      case 'filterChanged':
        return this.letIn(state, action.committedSeq);
      case 'dataChanged':
        return this.decide(this.dropGone(state));
      case 'settingsChanged':
        return action.changed.limit === undefined
          ? startAnew(state, action.changed)
          : this.decide(startAnew(state, action.changed));
      case 'updated':
        return this.intoRanges(state);
    }
  }

  /** Another range takes a value that lies outside it to its nearest end. */
  private intoRanges(state: ViewState): ViewState {
    const { sliders } = this.settings;
    const into = (value: number, { min, max }: SliderRange) =>
      Math.min(max, Math.max(min, value));
    const linkDistance = into(state.linkDistance, sliders.linkDistance);
    const repulsion = into(state.repulsion, sliders.repulsion);
    const textSize =
      state.textSize === null ? null : into(state.textSize, sliders.textSize);
    const slid =
      linkDistance !== state.linkDistance || repulsion !== state.repulsion;
    return {
      ...state,
      linkDistance,
      repulsion,
      textSize,
      layoutCommit: state.layoutCommit + (slid ? 1 : 0),
    };
  }

  /**
   * Of several selected nodes, or while there can be several, those that are no
   * longer shown leave, whatever the reason. A single one that was chosen while
   * it was not shown stays until it has been shown.
   */
  judge(state: ViewState, action: ViewAction): ViewState {
    const { selected, unseen } = state;
    if (this.settings.selection.max === 1 && selected.length < 2) return state;
    // Steps of one update, which may hide a node between them: judged once, by
    // the action that ends it.
    if (
      action.type === 'settingsChanged' ||
      action.type === 'dataChanged' ||
      action.type === 'filterChanged'
    ) {
      return state;
    }
    const shown = selected.filter((id) => this.shows(state, id));
    if (shown.length === selected.length) return { ...state, unseen: null };
    const [only = null] = selected;
    return selected.length === 1 &&
      (action.type === 'selectNode' || only === unseen)
      ? { ...state, unseen: only }
      : { ...choose(state, shown), unseen: null };
  }

  private toggle(state: ViewState, node: NodeId): ViewState {
    const { selected } = state;
    if (!this.shows(state, node)) return state;
    if (selected.includes(node)) {
      const others = selected.filter((id) => id !== node);
      return { ...choose(state, others), awaiting: null };
    }
    // One that is not shown gives its place to the new one.
    const shown = selected.filter((id) => this.shows(state, id));
    return this.selectAll(state, [...selected, node], shown.length + 1);
  }

  /** Refused when `count`, the shown ones among the nodes, is too many. */
  private selectAll(
    state: ViewState,
    nodes: readonly NodeId[],
    count: number,
  ): ViewState {
    const { max } = this.settings.selection;
    return count > max
      ? {
          ...state,
          notice: { seq: nextNotice(state), kind: 'selectionFull', max },
        }
      : { ...choose(state, nodes), awaiting: null };
  }

  private by({ focus, hidden, removed, over }: ViewState): ShownBy {
    return { focus, hidden, removed, over, filter: this.filter };
  }

  /** Decides anew whom the limit leaves out. */
  private decide(state: ViewState): ViewState {
    return { ...state, over: decideOver(this.graph, state, this.filter) };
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
    return this.decide({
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
    });
  }

  private expand(state: ViewState, node: NodeId): ViewState {
    if (!this.shows(state, node)) return state;
    const plan = planExpansion(this.graph, state, this.filter, node);
    return plan?.asks === true
      ? { ...state, asking: node }
      : this.bringIn({ ...state, asking: null }, node, plan?.comes ?? []);
  }

  private answer(state: ViewState, answer: ExpansionAnswer): ViewState {
    const { asking } = state;
    if (asking === null) return state;
    const answered = { ...state, asking: null };
    if (answer === 'cancel') return answered;
    if (answer === 'focus') return this.focus(answered, asking);
    const plan = planExpansion(this.graph, state, this.filter, asking);
    if (answer !== 'makeRoom' || plan === null || plan.fits === 0) return state;
    const { comes, fits, hides } = plan;
    const next = this.bringIn(
      hide(answered, hides),
      asking,
      comes.slice(0, fits),
    );
    return { ...next, over: new Set([...next.over, ...comes.slice(fits)]) };
  }

  /** Shows the neighbours of a node; `comes` are those that a limit admits. */
  private bringIn(
    state: ViewState,
    node: NodeId,
    comes: readonly NodeId[],
  ): ViewState {
    const neighbours = this.neighbours(node);
    const joined =
      state.focus === null
        ? state
        : { ...state, focus: join(state.focus, neighbours, node) };
    const next = callFor(
      withHidden(
        { ...joined, over: without(state.over, comes) },
        without(hiddenInView(joined), neighbours),
      ),
      comes,
    );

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
      called: next.called.filter((id) => id !== node),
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
    // Judged without the limit, which must hide nobody for good.
    const full = { ...state, focus: null, over: NONE_OVER };
    return this.decide({
      ...hide(full, leftAlone(this.graph, this.by(full), state.focus.removed)),
      camera: { seq: state.camera.seq + 1, kind: 'restore', thenCentre },
    });
  }

  /**
   * Undoes what hides the node, and nothing more. A removed node stays away.
   * What the application's filter keeps away waits until that lets it in. When
   * a limit leaves no room, another node gives way.
   */
  private reveal(state: ViewState, id: NodeId, focus: boolean): ViewState {
    const node = this.graph.nodes.get(id);
    if (node === undefined) return state;
    const reasons = hiddenReasonsOf(node, this.by(state));
    if (reasons.includes('removed')) return state;

    const filtered = reasons.includes('filtered');
    if (focus && !filtered) {
      const back = { ...state, hidden: without(state.hidden, [id]) };
      return this.focus(callFor(back, [id]), id);
    }
    const awaiting = filtered ? { node: id, focus } : null;
    let next: ViewState = { ...state, awaiting };
    const ends = reasons.includes('notInFocus');
    if (ends) {
      next = this.endFocus(next, filtered ? null : id);
    } else if (!filtered) {
      next = centreOn(next, id);
    }
    // Last, because the full graph has hidden nodes of its own.
    next = withHidden(next, without(hiddenInView(next), [id]));
    if (state.limit === null || filtered) return next;
    next = callFor(next, [id]);
    if (ends) return this.decide(next);
    const over = exchange(this.graph, next, this.filter, id);
    return over === null ? state : { ...next, over };
  }

  /** The node that "Show it" waits for is shown when the filter allows it. */
  private letIn(state: ViewState, committedSeq: number): ViewState {
    const { awaiting, camera } = state;
    if (awaiting === null || this.filter.nodes.has(awaiting.node)) {
      return this.decide(state);
    }
    const next = this.decide(
      callFor({ ...state, awaiting: null }, [awaiting.node]),
    );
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
      ...choose(state, state.selected.filter(has)),
      highlight: orNull(state.highlight),
      hidden: kept(state.hidden),
      removed: kept(state.removed),
      pins: kept(state.pins),
      pins3D: new Map([...state.pins3D].filter(([id]) => has(id))),
      called: state.called.filter(has),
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

/** The only place where the selection is written. */
function choose(state: ViewState, selected: readonly NodeId[]): ViewState {
  return { ...state, selected, selection: selected.at(-1) ?? null };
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
      called: values.limit === null ? NONE_CALLED : state.called,
    },
    layout ?? state.layout,
  );
}

/** Hides the nodes in the view in question: the focus, else the full graph. */
function hide(state: ViewState, nodes: readonly NodeId[]): ViewState {
  const gone = new Set(nodes);
  return {
    ...withHidden(state, new Set([...hiddenInView(state), ...nodes])),
    called: state.called.filter((id) => !gone.has(id)),
  };
}

/** Puts nodes before all others that were called for, while there is a limit. */
function callFor(state: ViewState, nodes: readonly NodeId[]): ViewState {
  return state.limit === null
    ? state
    : { ...state, called: [...new Set([...nodes, ...state.called])] };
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

const toStep = (value: number, range: SliderRange) =>
  valueAt(stepOf(value, range), range);

/** Puts the objects of `before` in place of equal ones, up to the whole. */
function keepSame(before: ViewState, after: ViewState): ViewState {
  if (after === before) return before;
  return orSame(before, {
    ...after,
    selected: sameList(before.selected, after.selected),
    hidden: sameSet(before.hidden, after.hidden),
    removed: sameSet(before.removed, after.removed),
    pins: sameSet(before.pins, after.pins),
    pins3D: sameMap(before.pins3D, after.pins3D, samePoint),
    over: sameSet(before.over, after.over),
    called: sameList(before.called, after.called),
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

function sameList<T>(before: readonly T[], after: readonly T[]) {
  return before.length === after.length &&
    after.every((item, index) => item === before[index])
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
