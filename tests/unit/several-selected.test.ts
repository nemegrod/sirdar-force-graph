import { describe, expect, it } from 'vitest';
import { NO_FILTER } from '../../src/core/data/filter.js';
import type { Filter } from '../../src/core/data/graph.js';
import { resolveSettings } from '../../src/core/settings.js';
import { groupOf } from '../../src/core/stage/stage-input.js';
import { deriveView } from '../../src/core/view/derive-view.js';
import { initialViewState } from '../../src/core/view/initial-view-state.js';
import type { ViewAction, ViewState } from '../../src/core/view/types.js';
import { viewReducer } from '../../src/core/view/view-reducer.js';
import { fifty, graphOf } from '../helpers/graphs.js';

const graph = graphOf(fifty());
const start = initialViewState(resolveSettings({}));

/** Applies the actions with this `selection.max`. */
const under =
  (max: number, filter: Filter = NO_FILTER, model = graph) =>
  (state: ViewState, ...actions: ViewAction[]) =>
    actions.reduce(
      (now, action) =>
        viewReducer(
          model,
          filter,
          resolveSettings({ selection: { max } }),
          now,
          action,
        ),
      state,
    );
const act = under(3);
const on = (
  type: 'selectNode' | 'toggleNode' | 'hideNode' | 'removeNode' | 'focusNode',
  node: string,
): ViewAction => ({ type, node });
const select = (...nodes: string[]): ViewAction => ({
  type: 'selectNodes',
  nodes,
});
const updated: ViewAction = { type: 'updated' };

describe('the selection', () => {
  it('is a list in the order chosen, with the last as the one node', () => {
    const three = act(
      start,
      on('selectNode', 'n1'),
      on('toggleNode', 'n3'),
      on('toggleNode', 'n2'),
    );
    expect(three).toMatchObject({
      selected: ['n1', 'n3', 'n2'],
      selection: 'n2',
    });
    expect(act(three, on('toggleNode', 'n2'))).toMatchObject({
      selected: ['n1', 'n3'],
      selection: 'n3',
    });
    expect(act(three, on('selectNode', 'n1')).selected).toEqual(['n1']);
    for (const type of ['clearSelection', 'stageEscape'] as const) {
      expect(act(three, { type })).toMatchObject({
        selected: [],
        selection: null,
      });
    }
  });

  it('is replaced by nodes that are known and shown, each once', () => {
    const hidden = act(start, on('hideNode', 'n5'), on('selectNode', 'n9'));
    const state = act(hidden, select('n2', 'nobody', 'n5', 'n1', 'n2', 'n4'));
    expect(state.selected).toEqual(['n2', 'n1', 'n4']);
    expect(state.notice).toBeNull();
    expect(act(state, select('n2', 'n1', 'n4'))).toBe(state);
    expect(act(state, on('toggleNode', 'n5'))).toBe(state);
    expect(act(state, select('n5')).selected).toEqual([]);
  });

  it('refuses more than the maximum, with a notice each time', () => {
    const full = act(start, select('n1', 'n2', 'n3'));
    const refused = act(full, on('toggleNode', 'n4'));
    expect(refused.selected).toBe(full.selected);
    expect(refused.notice).toEqual({ seq: 1, kind: 'selectionFull', max: 3 });
    const again = act(refused, select('n1', 'n2', 'n3', 'n4'));
    expect(again.selected).toBe(full.selected);
    expect(again.notice).toEqual({ seq: 2, kind: 'selectionFull', max: 3 });

    // A lowered maximum takes nobody out, and lets nobody in.
    const less = under(2)(full, updated);
    expect(less.selected).toBe(full.selected);
    expect(
      under(2)(less, on('toggleNode', 'n1'), on('toggleNode', 'n4')),
    ).toMatchObject({ selected: ['n2', 'n3'], notice: { max: 2 } });
  });

  it('is of one node at 1, which stays while it is not shown', () => {
    const one = under(1);
    const state = one(start, select('n1', 'nobody'));
    expect(state.selected).toEqual(['n1']);
    expect(one(state, select('n1', 'n2'))).toMatchObject({
      selected: ['n1'],
      notice: { kind: 'selectionFull', max: 1 },
    });
    expect(
      one(state, on('hideNode', 'n1'), on('focusNode', 'n13'), updated),
    ).toMatchObject({ selected: ['n1'], selection: 'n1' });
  });
});

describe('a selected node that is no longer shown', () => {
  const three = act(start, select('n1', 'n2', 'n3'));

  it.each([
    ['hidden', act(three, on('hideNode', 'n2'))],
    ['removed', act(three, on('removeNode', 'n2'))],
    [
      'filtered out',
      under(3, { nodes: new Map([['n2', []]]), links: new Set() })(
        three,
        { type: 'filterChanged', committedSeq: 1 },
        updated,
      ),
    ],
    [
      'gone from the data',
      under(
        3,
        NO_FILTER,
        graphOf({
          nodes: fifty().nodes.filter(({ id }) => id !== 'n2'),
          links: [],
        }),
      )(three, { type: 'dataChanged' }, updated),
    ],
  ])('leaves when it is %s', (_why, state) => {
    expect(state).toMatchObject({ selected: ['n1', 'n3'], selection: 'n3' });
    expect(act(state, { type: 'bringAllBack' }).selected).toEqual(['n1', 'n3']);
  });

  it('leaves when the focus or the limit leaves it out', () => {
    // The neighbours of n13 are n0 and n40 to n49.
    const state = act(start, select('n1', 'n0', 'n40'));
    const focused = act(state, on('focusNode', 'n13'));
    expect(focused.selected).toEqual(['n0', 'n40']);
    expect(act(focused, { type: 'showFullGraph' }).selected).toEqual([
      'n0',
      'n40',
    ]);

    const limited = act(
      { ...state, limit: 50 },
      { type: 'setLimit', value: 5 },
    );
    expect(limited).toMatchObject({ selected: ['n1', 'n0'], selection: 'n0' });
  });

  it('stays alone when it was chosen so, until it has been shown', () => {
    const away = act(three, on('hideNode', 'n9'), on('selectNode', 'n9'));
    expect(away).toMatchObject({ selected: ['n9'], unseen: 'n9' });
    expect(act(away, { type: 'setNodeLabels', on: false }).selected).toEqual([
      'n9',
    ]);
    // Another that is added takes its place.
    expect(act(away, on('toggleNode', 'n4')).selected).toEqual(['n4']);
    const back = act(away, { type: 'bringAllBack' });
    expect(back).toMatchObject({ selected: ['n9'], unseen: null });
    expect(act(back, on('hideNode', 'n9')).selected).toEqual([]);
  });

  it('is judged after the whole of an update', () => {
    const state = act({ ...start, limit: 3 }, select('n2'));
    // The new data brings a node before it, which the new filter keeps away.
    const data = fifty();
    const more = graphOf({ ...data, nodes: [{ id: 'new' }, ...data.nodes] });
    const filter = { nodes: new Map([['new', []]]), links: new Set<string>() };
    const between = under(3, NO_FILTER, more)(state, { type: 'dataChanged' });
    expect(between.over.has('n2')).toBe(true);
    const after = under(3, filter, more)(
      between,
      { type: 'filterChanged', committedSeq: 1 },
      updated,
    );
    expect(after.selected).toEqual(['n2']);
  });
});

it('a drag of a node takes the others that are selected with it', () => {
  const state = act(start, select('n1', 'n2', 'n3'));
  const group = (now: ViewState, node: string) =>
    groupOf(now, deriveView(graph, { ...now, filter: NO_FILTER }), node);
  expect(group(state, 'n2')).toEqual(['n2', 'n1', 'n3']);
  expect(group(state, 'n4')).toEqual(['n4']);
  expect(group(act(state, on('selectNode', 'n2')), 'n2')).toEqual(['n2']);
  expect(group({ ...state, hidden: new Set(['n3']) }, 'n2')).toEqual([
    'n2',
    'n1',
  ]);
});
