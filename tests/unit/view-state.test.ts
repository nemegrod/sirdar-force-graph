import { describe, expect, it } from 'vitest';
import { NO_FILTER } from '../../src/core/data/filter.js';
import type { Filter, Graph } from '../../src/core/data/graph.js';
import { resolveSettings } from '../../src/core/settings.js';
import { deriveView } from '../../src/core/view/derive-view.js';
import { hiddenReasonsOf } from '../../src/core/view/hidden-reasons.js';
import { initialViewState } from '../../src/core/view/initial-view-state.js';
import type { ViewAction, ViewState } from '../../src/core/view/types.js';
import { viewReducer } from '../../src/core/view/view-reducer.js';
import {
  bakery,
  graphOf,
  linksOf,
  sized,
  type GraphData,
} from '../helpers/graphs.js';

const settings = resolveSettings({});
const initial = initialViewState(settings);
const graph = graphOf(bakery());

/** A filter that keeps these nodes away. */
const without = (...ids: string[]): Filter => ({
  nodes: new Map(ids.map((id) => [id, []])),
  links: new Set(),
});
const reduce = (
  model: Graph,
  state: ViewState,
  action: ViewAction,
  filter = NO_FILTER,
) => viewReducer(model, filter, settings, state, action);
const view = (model: Graph, state: ViewState, filter = NO_FILTER) =>
  deriveView(model, { ...state, filter });

const sorted = (ids: Iterable<string>) => [...ids].sort();
const step = (state: ViewState, action: ViewAction, filter?: Filter) =>
  reduce(graph, state, action, filter);
/** The state after the actions, from the initial state. */
const after = (...actions: ViewAction[]) =>
  actions.reduce<ViewState>((state, action) => step(state, action), initial);
/** The same under a filter. */
const under = (filter: Filter, ...actions: ViewAction[]) =>
  actions.reduce<ViewState>(
    (state, action) => step(state, action, filter),
    initial,
  );
const shown = (state: ViewState, filter?: Filter) =>
  sorted(view(graph, state, filter).shownNodes);

const focus = (node: string): ViewAction => ({ type: 'focusNode', node });
const expand = (node: string): ViewAction => ({ type: 'expandNode', node });
const reveal = (node: string, focused = false): ViewAction => ({
  type: 'revealNode',
  node,
  focus: focused,
});

const allNodes = sorted(graph.nodes.keys());
const mixerFocus = ['Machine', 'bakery', 'cooler', 'mixer', 'oven'];

describe('initial view state', () => {
  it('has the values of the settings, and nothing chosen', () => {
    expect(initial).toEqual({
      selection: null,
      selected: [],
      unseen: null,
      highlight: null,
      focus: null,
      hidden: new Set(),
      removed: new Set(),
      nodeLabels: true,
      linkLabels: false,
      layout: 'force',
      linkDistance: 80,
      repulsion: 300,
      textSize: null,
      layoutCommit: 0,
      layoutReset: 0,
      pins: new Set(),
      pins3D: new Map(),
      camera: { seq: 1, kind: 'fitAndFollow' },
      notice: null,
      awaiting: null,
      limit: null,
      over: new Set(),
      called: [],
      asking: null,
    });
    expect(shown(initial)).toEqual(allNodes);
    expect(view(graph, initial).shownLinks).toEqual(graph.links);
  });
});

describe('focus and expand', () => {
  it('keeps the node, its neighbours and the links among them', () => {
    const state = after(focus('mixer'));

    expect(shown(state)).toEqual(mixerFocus);
    expect(
      sorted(
        view(graph, state).shownLinks.map((l) => `${l.source} ${l.target}`),
      ),
    ).toEqual([
      'cooler Machine',
      'cooler mixer',
      'mixer Machine',
      'mixer bakery',
      'mixer mixer',
      'mixer oven',
      'oven Machine',
      'oven cooler',
    ]);
    expect(state.focus?.root).toBe('mixer');
    expect(sorted(state.focus!.broughtInBy.keys())).toEqual([
      'Machine',
      'bakery',
      'cooler',
      'oven',
    ]);
    expect(new Set(state.focus!.broughtInBy.values())).toEqual(
      new Set(['mixer']),
    );
    expect(state.camera).toEqual({ seq: 2, kind: 'fitAndFollow' });
  });

  it('adds the neighbours of an expanded node and leaves the camera', () => {
    const focused = after(focus('mixer'));
    const state = step(focused, expand('bakery'));

    expect(shown(state)).toEqual([...mixerFocus, 'Room', 'trolley'].sort());
    expect(state.focus?.broughtInBy.get('trolley')).toBe('bakery');
    expect(state.focus?.broughtInBy.get('oven')).toBe('mixer');
    expect(state.notice).toBeNull();
    expect(state.camera).toBe(focused.camera);
  });

  it('tells the hidden neighbours when an expansion shows no node', () => {
    const filter = without('Machine');
    const unfocused = under(filter, expand('mixer'));
    expect(unfocused.focus).toBeNull();
    expect(unfocused.notice).toEqual({ seq: 1, kind: 'expanded', away: 1 });

    const focused = under(filter, focus('mixer'), expand('mixer'));
    expect(focused.notice).toEqual({ seq: 1, kind: 'expanded', away: 1 });
    expect(step(focused, { type: 'dismissNotice', seq: 2 })).toBe(focused);
    expect(step(focused, { type: 'dismissNotice', seq: 1 }).notice).toBeNull();
  });

  it('ends the focus on "Show full graph" and restores the view', () => {
    const state = after(focus('mixer'), { type: 'showFullGraph' });

    expect(state.focus).toBeNull();
    expect(shown(state)).toEqual(allNodes);
    expect(state.camera).toEqual({ seq: 3, kind: 'restore', thenCentre: null });
  });

  it('focuses on a node that is hidden or outside, not on one kept away', () => {
    const inFocus = after(
      { type: 'hideNode', node: 'spare' },
      focus('mixer'),
      focus('spare'),
    );
    expect(shown(inFocus)).toEqual(['spare']);

    expect(under(without('oven'), focus('oven'))).toBe(initial);
    const removed = after({ type: 'removeNode', node: 'oven' });
    expect(step(removed, focus('oven'))).toBe(removed);
  });
});

describe('the filter limits, focus and expand choose within', () => {
  it('keeps nodes and their links away, and single links', () => {
    const filter = without('Machine');
    expect(shown(initial, filter)).toEqual(
      allNodes.filter((id) => id !== 'Machine'),
    );
    const [first] = graph.links;
    const noLink = { nodes: new Map(), links: new Set([first!.id]) };
    const limited = view(graph, initial, noLink);
    expect(limited.shownNodes.size).toBe(graph.nodes.size);
    expect(limited.shownLinks).toEqual(graph.links.slice(1));
  });

  it('keeps the focus and counts what is kept away', () => {
    const focused = after(focus('mixer'));
    const some = view(graph, focused, without('Machine', 'bakery'));
    expect(sorted(some.shownNodes)).toEqual(['cooler', 'mixer', 'oven']);
    expect([some.filteredMembers, some.rootAway]).toEqual([2, null]);

    const all = view(graph, focused, without(...mixerFocus));
    expect(all.shownNodes.size).toBe(0);
    expect([all.filteredMembers, all.rootAway]).toEqual([4, 'filtered']);
  });

  it('expands within the limits, and makes members of the others', () => {
    const filter = without('Machine', 'Room');
    const state = under(filter, focus('mixer'), expand('bakery'));

    expect(shown(state, filter)).toEqual([
      'bakery',
      'cooler',
      'mixer',
      'oven',
      'trolley',
    ]);
    expect(state.focus?.members.has('Room')).toBe(true);
    expect(state.notice).toBeNull();
  });
});

describe('selection, highlight and reveal', () => {
  it('selects, highlights, centres and clears', () => {
    const selected = after({ type: 'selectNode', node: 'oven' });
    expect(selected.selection).toBe('oven');
    expect(selected.camera).toBe(initial.camera);
    expect(step(selected, { type: 'clearSelection' }).selection).toBeNull();

    const marked = after({ type: 'highlightNode', node: 'oven' });
    expect(marked).toEqual({ ...initial, highlight: 'oven' });
    expect(step(marked, { type: 'clearHighlight' })).toEqual(initial);

    const centred = after({ type: 'centreNode', node: 'oven' });
    expect(centred.camera).toEqual({ seq: 2, kind: 'centre', node: 'oven' });
    const away = after(focus('spare'));
    expect(step(away, { type: 'centreNode', node: 'oven' })).toBe(away);
  });

  it('reveals a hidden node, or one outside the focus', () => {
    const hidden = after({ type: 'hideNode', node: 'spare' }, reveal('spare'));
    expect(hidden.hidden.size).toBe(0);
    expect(hidden.camera).toEqual({ seq: 2, kind: 'centre', node: 'spare' });

    const outside = after(focus('mixer'), reveal('trolley'));
    expect(outside.focus).toBeNull();
    expect(outside.camera).toEqual({
      seq: 3,
      kind: 'restore',
      thenCentre: 'trolley',
    });

    const focused = after(focus('mixer'), reveal('trolley', true));
    expect(focused.focus?.root).toBe('trolley');
  });

  it('waits for the filter to let a revealed node in', () => {
    const filter = without('trolley');
    const waiting = under(filter, focus('mixer'), reveal('trolley'));
    expect(waiting.focus).toBeNull();
    expect(waiting.camera).toMatchObject({ kind: 'restore', thenCentre: null });
    expect(waiting.awaiting).toEqual({ node: 'trolley', focus: false });

    const changed = (committedSeq: number): ViewAction => ({
      type: 'filterChanged',
      committedSeq,
    });
    // Not yet: another filter keeps it away as well.
    expect(step(waiting, changed(2), filter)).toBe(waiting);
    // The return is not drawn: one movement for both.
    expect(step(waiting, changed(2))).toMatchObject({
      awaiting: null,
      camera: { seq: 3, kind: 'restore', thenCentre: 'trolley' },
    });
    expect(step(waiting, changed(3))).toMatchObject({
      awaiting: null,
      camera: { seq: 4, kind: 'centre', node: 'trolley' },
    });
    const focused = under(filter, reveal('trolley', true));
    expect(step(focused, changed(1)).focus?.root).toBe('trolley');

    for (const action of [
      { type: 'selectNode', node: 'oven' },
      focus('oven'),
      { type: 'clearHighlight' },
      { type: 'showFullGraph' },
      { type: 'bringAllBack' },
    ] satisfies ViewAction[]) {
      expect(step(waiting, action, filter).awaiting, action.type).toBeNull();
    }
    const same: ViewAction = { type: 'selectNode', node: 'trolley' };
    expect(step(waiting, same, filter).awaiting).toBe(waiting.awaiting);
  });

  it('undoes on Escape the highlight, then the focus, then the selection', () => {
    const chosen = after(
      focus('mixer'),
      { type: 'highlightNode', node: 'oven' },
      { type: 'selectNode', node: 'oven' },
    );
    const escape: ViewAction = { type: 'stageEscape' };

    const first = step(chosen, escape);
    expect([first.highlight, first.focus, first.selection]).toEqual([
      null,
      chosen.focus,
      'oven',
    ]);
    const second = step(first, escape);
    expect([second.focus, second.selection]).toEqual([null, 'oven']);
    expect(second.camera.kind).toBe('restore');
    const third = step(second, escape);
    expect(third.selection).toBeNull();
    expect(step(third, escape)).toBe(third);
  });
});

describe('layout, pins and settings', () => {
  const chosen = () =>
    after(
      focus('mixer'),
      { type: 'highlightNode', node: 'oven' },
      { type: 'selectNode', node: 'cooler' },
    );
  const pin = (name: string): ViewAction => ({
    type: 'pinNode',
    node: name,
  });

  it('pins and unpins, and releases pins on another layout or a reset', () => {
    const pinned = after(pin('mixer'), pin('oven'));
    expect(sorted(pinned.pins)).toEqual(['mixer', 'oven']);
    expect(
      sorted(step(pinned, { type: 'unpinNode', node: 'oven' }).pins),
    ).toEqual(['mixer']);
    expect(step(pinned, { type: 'unpinAll' }).pins.size).toBe(0);

    const layered = step(pinned, { type: 'setLayout', layout: 'layered' });
    expect(layered.layout).toBe('layered');
    expect(layered.pins.size).toBe(0);
    expect(layered.camera).toEqual({ seq: 2, kind: 'fitAndFollow' });

    const reset = after(
      { type: 'setLayout', layout: 'radial' },
      { type: 'setLinkDistance', value: 120, final: true },
      { type: 'setRepulsion', value: 500, final: true },
      pin('mixer'),
      { type: 'resetLayout' },
    );
    expect(reset).toMatchObject({
      linkDistance: 80,
      repulsion: 300,
      layoutReset: 1,
      layout: 'radial',
      // Once for the other layout, once for the reset.
      camera: { seq: 3, kind: 'fitAndFollow' },
    });
    expect(reset.pins.size).toBe(0);
  });

  it('keeps slider values in range and step and counts final values', () => {
    const moving = after({
      type: 'setLinkDistance',
      value: 124,
      final: false,
    });
    expect([moving.linkDistance, moving.layoutCommit]).toEqual([120, 0]);

    const done = step(moving, {
      type: 'setRepulsion',
      value: 9000,
      final: true,
    });
    expect([done.repulsion, done.layoutCommit]).toEqual([800, 1]);
  });

  it('takes a value into another range at the end of an update', () => {
    const chosen = after({ type: 'setLinkDistance', value: 150, final: true });
    const under = (linkDistance: { min?: number; max?: number }) =>
      viewReducer(
        graph,
        NO_FILTER,
        resolveSettings({ sliders: { linkDistance } }),
        chosen,
        { type: 'updated' },
      );
    expect(under({ max: 155 })).toBe(chosen);
    expect(under({ max: 120 })).toMatchObject({
      linkDistance: 120,
      layoutCommit: chosen.layoutCommit + 1,
    });
    expect(under({ min: 170 }).linkDistance).toBe(170);
  });

  it('sizes the text apart from the layout', () => {
    const sized = after({ type: 'setTextSize', value: 20.4 });
    expect(sized).toEqual({ ...after(), textSize: 20 });
    const then = (action: ViewAction, given = {}) =>
      viewReducer(
        graph,
        NO_FILTER,
        resolveSettings({ sliders: { textSize: given } }),
        sized,
        action,
      );
    expect(then({ type: 'setTextSize', value: NaN })).toBe(sized);
    expect(then({ type: 'updated' })).toBe(sized);
    expect(then({ type: 'updated' }, { max: 16 })).toEqual({
      ...sized,
      textSize: 16,
    });
    expect(then({ type: 'resetLayout' }).textSize).toBeNull();
  });

  it('sets the label switches', () => {
    expect(
      after(
        { type: 'setNodeLabels', on: false },
        { type: 'setLinkLabels', on: true },
      ),
    ).toMatchObject({
      nodeLabels: false,
      linkLabels: true,
    });
  });

  it('leaves focus, selection and highlight on pin, layout and bringing back', () => {
    const actions: ViewAction[] = [
      pin('mixer'),
      { type: 'unpinNode', node: 'mixer' },
      pin('oven'),
      { type: 'unpinAll' },
      { type: 'setLayout', layout: 'grouped' },
      { type: 'resetLayout' },
      { type: 'setLinkDistance', value: 100, final: true },
      { type: 'setRepulsion', value: 100, final: true },
      { type: 'bringAllBack' },
      { type: 'setNodeLabels', on: false },
      { type: 'setLinkLabels', on: true },
    ];
    let state = chosen();
    const { focus: focused, selection, highlight } = state;

    for (const action of actions) {
      state = step(state, action);

      expect(state.focus, action.type).toBe(focused);
      expect(state.selection, action.type).toBe(selection);
      expect(state.highlight, action.type).toBe(highlight);
    }
  });

  it('leaves pins and layout on focus, expand and bringing back', () => {
    const start = after({ type: 'setLayout', layout: 'layered' }, pin('spare'));
    const end = [
      focus('mixer'),
      expand('bakery'),
      { type: 'bringAllBack' } as const,
      { type: 'showFullGraph' } as const,
    ].reduce((state, action) => step(state, action), start);

    expect(end.pins).toEqual(start.pins);
    expect(end.layout).toBe('layered');
  });
});

describe('the pins of 3D', () => {
  const at = { x: 1, y: 2, z: 3 };
  const pin3D = (name: string, place = at): ViewAction => ({
    type: 'pinNode3D',
    node: name,
    at: place,
  });

  it('change by their own three actions, which change nothing else', () => {
    const start = after({ type: 'pinNode', node: 'oven' });
    const pinned = [pin3D('mixer'), pin3D('oven')].reduce(
      (state, action) => step(state, action),
      start,
    );
    expect(sorted(pinned.pins3D.keys())).toEqual(['mixer', 'oven']);
    expect({ ...pinned, pins3D: start.pins3D }).toEqual(start);

    const moved = step(pinned, pin3D('mixer', { x: 4, y: 5, z: 6 }));
    expect(moved.pins3D.get('mixer')).toEqual({ x: 4, y: 5, z: 6 });

    const one = step(moved, { type: 'unpinNode3D', node: 'oven' });
    expect(sorted(one.pins3D.keys())).toEqual(['mixer']);
    const none = step(moved, { type: 'unpinAll3D' });
    expect(none.pins3D.size).toBe(0);
    expect(none.pins).toBe(start.pins);
    expect(step(none, { type: 'unpinAll3D' })).toBe(none);
    expect(step(none, { type: 'unpinNode3D', node: 'mixer' })).toBe(none);
    expect(step(none, pin3D('nothing'))).toBe(none);
  });

  it('are left by the actions on the pins and the layout of 2D', () => {
    const pinned = after(pin3D('mixer'), { type: 'pinNode', node: 'oven' });
    const actions: ViewAction[] = [
      { type: 'unpinNode', node: 'mixer' },
      { type: 'unpinAll' },
      { type: 'setLayout', layout: 'layered' },
      { type: 'resetLayout' },
    ];
    for (const action of actions) {
      expect(step(pinned, action).pins3D, action.type).toBe(pinned.pins3D);
    }
  });
});

describe('unmet preconditions', () => {
  it('return the same state for an unknown node', () => {
    for (const type of [
      'selectNode',
      'highlightNode',
      'centreNode',
      'focusNode',
      'expandNode',
      'collapseNode',
      'hideNode',
      'removeNode',
      'pinNode',
      'unpinNode',
    ] as const) {
      expect(step(initial, { type, node: 'nothing' }), type).toBe(initial);
    }
    expect(step(initial, reveal('nothing'))).toBe(initial);
  });

  it('return the same state for each other precondition', () => {
    const filter = without('Machine');
    const actions: ViewAction[] = [
      focus('Machine'),
      expand('Machine'),
      { type: 'showFullGraph' },
      { type: 'setLayout', layout: 'force' },
      { type: 'setLayout', layout: 'spiral' as 'force' },
      { type: 'setLinkDistance', value: NaN, final: true },
      { type: 'unpinNode', node: 'mixer' },
      { type: 'unpinAll' },
      { type: 'stageEscape' },
      { type: 'dismissNotice', seq: 1 },
      { type: 'dataChanged' },
      { type: 'filterChanged', committedSeq: 0 },
    ];
    for (const action of actions) {
      expect(step(initial, action, filter), action.type).toBe(initial);
    }
  });

  it('keep the state and its parts when nothing in them alters', () => {
    const state = after(
      { type: 'selectNode', node: 'oven' },
      { type: 'pinNode', node: 'oven' },
      focus('mixer'),
    );
    for (const action of [
      { type: 'selectNode', node: 'oven' },
      { type: 'pinNode', node: 'oven' },
      { type: 'bringAllBack' },
      { type: 'setNodeLabels', on: true },
      { type: 'setRepulsion', value: 300, final: false },
    ] satisfies ViewAction[]) {
      expect(step(state, action), action.type).toBe(state);
    }
    const again = step(state, focus('mixer'));
    expect(again.focus).toBe(state.focus);
    expect(again.camera.seq).toBe(state.camera.seq + 1);
  });
});

describe('new starting values', () => {
  it('are taken over, a layout as by the user', () => {
    const pinned = after({ type: 'pinNode', node: 'oven' });
    const state = step(pinned, {
      type: 'settingsChanged',
      changed: { layout: 'radial', linkDistance: 83, linkLabels: true },
    });
    expect(state).toMatchObject({
      layout: 'radial',
      linkDistance: 83,
      layoutCommit: 1,
      linkLabels: true,
      camera: { seq: 2, kind: 'fitAndFollow' },
    });
    expect(state.pins.size).toBe(0);
  });
});

describe('new data', () => {
  const changed: ViewAction = { type: 'dataChanged' };
  /** The bakery without these nodes. */
  const less = (...ids: string[]) => {
    const { nodes, links }: GraphData = bakery();
    const kept = nodes.filter(({ id }) => !ids.includes(id));
    const has = (id: string) => kept.some((node) => node.id === id);
    return graphOf({
      nodes: kept,
      links: links.filter(({ source, target }) => has(source) && has(target)),
    });
  };

  it('drops what is gone and keeps the rest', () => {
    const state = after(
      { type: 'pinNode', node: 'oven' },
      { type: 'pinNode', node: 'mixer' },
      { type: 'hideNode', node: 'spare' },
      focus('mixer'),
      expand('bakery'),
      { type: 'selectNode', node: 'oven' },
      { type: 'highlightNode', node: 'mixer' },
      { type: 'removeNode', node: 'cooler' },
    );
    expect(reduce(graph, state, changed)).toBe(state);

    const next = reduce(less('oven', 'cooler', 'spare'), state, changed);
    expect(next).toMatchObject({ selection: null, highlight: 'mixer' });
    expect(sorted(next.pins)).toEqual(['mixer']);
    expect(next.hidden.size + next.removed.size).toBe(0);
    expect(sorted(next.focus!.members)).toEqual([
      'Machine',
      'Room',
      'bakery',
      'mixer',
      'trolley',
    ]);
    expect(next.camera).toBe(state.camera);

    // Those whose bringer is gone stay, and are brought in by none.
    const unbrought = reduce(less('bakery'), state, changed);
    expect(unbrought.focus!.members.has('trolley')).toBe(true);
    expect(unbrought.focus!.broughtInBy.has('trolley')).toBe(false);
  });

  it('ends the focus when its node is gone', () => {
    const state = after(focus('mixer'));
    const next = reduce(less('mixer'), state, changed);
    expect(next.focus).toBeNull();
    expect(next.camera).toEqual({ seq: 3, kind: 'restore', thenCentre: null });
  });
});

describe('the message', () => {
  it('says that there is nothing, or that nothing is shown', () => {
    expect(view(graph, initial).message).toBeNull();
    const none = without(...graph.nodes.keys());
    expect(view(graph, initial, none).message).toBe('nothingShown');
    const empty = graphOf({ nodes: [], links: [] });
    expect(view(empty, initial).message).toBe('noNodes');
  });

  it('says when the root of the focus has no neighbour', () => {
    expect(view(graph, after(focus('spare'))).rootIsolated).toBe(true);
    expect(view(graph, after(focus('mixer'))).rootIsolated).toBe(false);
  });
});

/*
 * In this graph `leaf` and `twig` link to nothing but their parent; `mid` also
 * links to `far`.
 */
const links = linksOf('hub>leaf', 'hub>mid', 'mid>far', 'far>twig');
const tree = graphOf({
  nodes: [...sized(links).nodes, { id: 'lone' }],
  links,
});

const on = (
  type: 'collapseNode' | 'hideNode' | 'removeNode' | 'revealNode',
  name: string,
): ViewAction =>
  type === 'revealNode'
    ? { type, node: name, focus: false }
    : { type, node: name };
const grow = (...actions: ViewAction[]) => then(initial, ...actions);
const then = (state: ViewState, ...actions: ViewAction[]) =>
  actions.reduce((now, action) => reduce(tree, now, action), state);
const seen = (state: ViewState) => sorted(view(tree, state).shownNodes);
const counts = (state: ViewState) => {
  const { hiddenCount, removedCount } = view(tree, state);
  return [hiddenCount, removedCount];
};
const all = sorted(tree.nodes.keys());
const but = (...gone: string[]) => all.filter((name) => !gone.includes(name));
const reset: ViewAction = { type: 'bringAllBack' };
const full: ViewAction = { type: 'showFullGraph' };

describe('collapse, hide and remove', () => {
  it('takes the companions, and the node for hide and remove', () => {
    const collapsed = grow(on('collapseNode', 'hub'));
    expect(seen(collapsed)).toEqual(but('leaf'));
    expect(counts(collapsed)).toEqual([1, 0]);

    const hidden = grow(on('hideNode', 'hub'));
    expect(seen(hidden)).toEqual(but('hub', 'leaf'));
    expect(counts(hidden)).toEqual([2, 0]);

    const removed = grow(on('removeNode', 'hub'));
    expect(seen(removed)).toEqual(but('hub', 'leaf'));
    expect(sorted(removed.removed)).toEqual(['hub']);
    expect(counts(removed)).toEqual([1, 1]);

    expect(counts(grow())).toEqual([0, 0]);
  });

  it('says when there is nothing to collapse, and what a node offers', () => {
    const state = grow(on('collapseNode', 'mid'));
    expect(state.notice).toEqual({ seq: 1, kind: 'nothingToCollapse' });
    expect(state.hidden.size).toBe(0);

    const derived = view(tree, grow());
    expect(derived.offers('hub')).toEqual({
      expand: 'allShown',
      collapse: true,
    });
    expect(derived.offers('mid').collapse).toBe(false);
    expect(derived.offers('lone').expand).toBe('noNeighbour');
    expect(view(tree, grow(on('collapseNode', 'hub'))).offers('hub')).toEqual({
      expand: 'some',
      collapse: false,
    });
  });

  it('leaves selection, highlight, pins, layout, camera and the old state', () => {
    for (const before of [
      grow(
        { type: 'setLayout', layout: 'layered' },
        { type: 'pinNode', node: 'leaf' },
        { type: 'highlightNode', node: 'hub' },
      ),
      grow({ type: 'focusNode', node: 'hub' }),
    ]) {
      for (const type of ['collapseNode', 'hideNode', 'removeNode'] as const) {
        const copy = structuredClone(before);
        const next = then(before, on(type, 'hub'));
        expect(next).toMatchObject({
          selection: before.selection,
          highlight: before.highlight,
          layout: before.layout,
        });
        expect(next.pins).toBe(before.pins);
        expect(next.camera).toBe(before.camera);
        const after = structuredClone(next);
        then(next, expand('mid'), full, reset);
        expect(next).toEqual(after);
        expect(before).toEqual(copy);
      }
    }
  });

  it('refuses a node that is unknown, hidden or removed', () => {
    const state = grow(on('hideNode', 'leaf'), on('removeNode', 'twig'));
    for (const type of ['collapseNode', 'hideNode', 'removeNode'] as const) {
      for (const name of ['leaf', 'twig', 'nothing']) {
        expect(then(state, on(type, name)), `${type} ${name}`).toBe(state);
      }
    }
    expect(then(state, on('revealNode', 'twig'))).toBe(state);
  });
});

describe('what comes back', () => {
  it('expands hidden neighbours back, never a removed one', () => {
    for (const start of [[], [focus('mid')]]) {
      const state = grow(
        ...start,
        expand('far'),
        on('hideNode', 'twig'),
        on('removeNode', 'hub'),
        on('collapseNode', 'mid'),
        expand('mid'),
      );
      expect(seen(state)).toContain('far');
      expect(seen(state)).not.toContain('hub');
      expect(state.notice).toBeNull();

      const again = then(state, expand('mid'));
      expect(again.notice).toEqual({ seq: 1, kind: 'expanded', away: 1 });
      expect(seen(then(again, expand('far')))).toContain('twig');
    }
  });

  it('starts a focus with nothing hidden and ends what it hid with it', () => {
    const before = grow(on('collapseNode', 'hub'));
    const focused = then(before, focus('mid'));
    expect(focused.focus?.hidden.size).toBe(0);
    expect(seen(focused)).toEqual(['far', 'hub', 'mid']);
    expect(counts(focused)).toEqual([0, 0]);

    const inFocus = then(focused, on('hideNode', 'far'));
    expect(seen(inFocus)).toEqual(['hub', 'mid']);
    expect(counts(inFocus)).toEqual([1, 0]);
    expect(inFocus.hidden).toBe(before.hidden);
    expect(view(tree, inFocus).filteredMembers).toBe(0);
    // Another root starts again.
    expect(then(inFocus, focus('hub')).focus?.hidden.size).toBe(0);

    const back = then(inFocus, full);
    expect(seen(back)).toEqual(but('leaf'));
  });

  it('keeps what was removed in a focus, with what it leaves alone', () => {
    const focused = grow(focus('far'), on('removeNode', 'far'));
    const moved = then(focused, focus('mid'));
    expect(sorted(moved.focus?.removed ?? [])).toEqual(['far']);

    // twig is no member of the second focus; only its link to far was shown.
    const back = then(moved, full);
    expect(seen(back)).toEqual(but('far', 'twig'));
    expect(counts(back)).toEqual([1, 1]);
  });

  it('keeps the focus when its root is hidden or removed', () => {
    for (const [type, away] of [
      ['hideNode', 'hidden'],
      ['removeNode', 'removed'],
    ] as const) {
      const before = grow(focus('mid'));
      const state = then(before, on(type, 'mid'));
      expect(state.focus?.root).toBe('mid');
      expect(state.focus?.members).toBe(before.focus?.members);
      expect(view(tree, state).rootAway).toBe(away);
      expect(view(tree, state).filteredMembers).toBe(0);
    }
  });

  it('shows by "Show it" the chosen node and no other', () => {
    const state = grow(on('hideNode', 'hub'));
    expect(seen(then(state, on('revealNode', 'leaf')))).toEqual(but('hub'));

    // A member hidden in the focus.
    const member = grow(
      focus('mid'),
      on('hideNode', 'far'),
      on('hideNode', 'hub'),
      on('revealNode', 'far'),
    );
    expect(member.focus).not.toBeNull();
    // mid had no other shown link, so it went with hub; far alone is back.
    expect(seen(member)).toEqual(['far']);

    // A node outside the focus, hidden in the full graph before.
    const outside = then(state, focus('far'), on('revealNode', 'leaf'));
    expect(outside.focus).toBeNull();
    expect(seen(outside)).toEqual(but('hub'));
  });

  it('empties every set on "Bring all back" and keeps the focus', () => {
    const state = grow(
      on('hideNode', 'twig'),
      focus('mid'),
      on('hideNode', 'far'),
      on('removeNode', 'hub'),
    );
    const next = then(state, reset);
    expect(next.focus?.root).toBe('mid');
    expect(next.focus?.members).toBe(state.focus?.members);
    expect(seen(next)).toEqual(['far', 'hub', 'mid']);
    expect(seen(then(next, full))).toEqual(all);
    expect(counts(next)).toEqual([0, 0]);
  });

  it('gives the reasons for absence in their order', () => {
    const { focus: focused } = grow(focus('hub'));
    if (focused === null) throw new Error('no focus');
    const node = tree.nodes.get('far')!;
    const set = new Set(['far']);
    const limits = { removed: set, filter: without('far'), over: set };

    expect(
      hiddenReasonsOf(node, {
        ...limits,
        focus: { ...focused, hidden: set },
        hidden: new Set(),
      }),
    ).toEqual(['removed', 'notInFocus', 'filtered', 'hidden']);
    expect(
      hiddenReasonsOf(node, { ...limits, focus: null, hidden: set }),
    ).toEqual(['removed', 'filtered', 'hidden']);
  });
});
