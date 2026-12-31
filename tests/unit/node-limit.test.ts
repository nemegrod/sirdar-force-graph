import { describe, expect, it } from 'vitest';
import { NO_FILTER } from '../../src/core/data/filter.js';
import type { Filter } from '../../src/core/data/graph.js';
import { resolveSettings } from '../../src/core/settings.js';
import { deriveView } from '../../src/core/view/derive-view.js';
import { initialViewState } from '../../src/core/view/initial-view-state.js';
import { decideOver, planExpansion } from '../../src/core/view/limit.js';
import type { ViewAction, ViewState } from '../../src/core/view/types.js';
import { viewReducer } from '../../src/core/view/view-reducer.js';
import { fifty, graphOf } from '../helpers/graphs.js';

const graph = graphOf(fifty());
/** `span(1, 3)` is n1, n2 and n3. */
const span = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => `n${first + i}`);
const without = (...ids: string[]): Filter => ({
  nodes: new Map(ids.map((id) => [id, []])),
  links: new Set(),
});

function start(nodes: number | null, filter = NO_FILTER): ViewState {
  const state = initialViewState(
    resolveSettings({ sliders: { limit: { normal: nodes } } }),
  );
  return then(state, filter, { type: 'dataChanged' });
}
function then(
  state: ViewState,
  filter: Filter,
  ...actions: ViewAction[]
): ViewState {
  const settings = resolveSettings({});
  return actions.reduce(
    (now, action) => viewReducer(graph, filter, settings, now, action),
    state,
  );
}
const act = (state: ViewState, ...actions: ViewAction[]) =>
  then(state, NO_FILTER, ...actions);
const on = (
  type: 'expandNode' | 'focusNode' | 'hideNode' | 'removeNode' | 'selectNode',
  node: string,
): ViewAction => ({ type, node });
const reveal = (node: string): ViewAction => ({
  type: 'revealNode',
  node,
  focus: false,
});
const answer = (given: 'makeRoom' | 'focus' | 'cancel'): ViewAction => ({
  type: 'answerExpansion',
  answer: given,
});
const setLimit = (value: number): ViewAction => ({ type: 'setLimit', value });
/** In the order given. */
const shown = (state: ViewState, filter = NO_FILTER) => [
  ...deriveView(graph, { ...state, filter }).shownNodes,
];

describe('whom the limit leaves out', () => {
  it('are those after the first in the order given', () => {
    const state = start(20);
    expect(shown(state)).toEqual(span(0, 19));
    expect([...decideOver(graph, state, NO_FILTER)]).toEqual(span(20, 49));
    const { hiddenReasons } = deriveView(graph, {
      ...state,
      filter: NO_FILTER,
    });
    expect(hiddenReasons('n30')).toEqual(['limit']);
  });

  it('are nobody without a limit, whatever is done', () => {
    const state = act(
      start(null),
      setLimit(5),
      on('focusNode', 'n13'),
      on('expandNode', 'n0'),
      reveal('n30'),
      answer('makeRoom'),
    );
    expect(state).toMatchObject({ limit: null, called: [], asking: null });
    expect(state.over.size).toBe(0);
    expect(planExpansion(graph, state, NO_FILTER, 'n0')).toBeNull();
  });

  it('are decided anew by filter and focus, the focused node first', () => {
    const filter = without('n0', 'n1');
    const filtered = then(start(20), filter, {
      type: 'filterChanged',
      committedSeq: 1,
    });
    expect(shown(filtered, filter)).toEqual(span(2, 21));

    const focused = act(start(5), on('focusNode', 'n13'));
    expect(shown(focused)).toEqual(['n0', 'n13', 'n40', 'n41', 'n42']);
    const view = deriveView(graph, { ...focused, filter: NO_FILTER });
    expect([view.rootAway, view.filteredMembers]).toEqual([null, 0]);
    // The return hides nobody but by the limit.
    const back = act(focused, { type: 'showFullGraph' });
    expect(shown(back)).toEqual(span(0, 4));
    expect(back.hidden.size).toBe(0);
  });

  it('let nobody in when one is hidden or removed, until all come back', () => {
    const less = act(start(20), on('hideNode', 'n1'), on('removeNode', 'n2'));
    expect(shown(less)).toEqual(['n0', ...span(3, 19)]);
    // The same limit again is no change.
    expect(act(less, setLimit(20))).toBe(less);
    expect(shown(act(less, { type: 'showFullGraph' }))).toHaveLength(18);
    expect(shown(act(less, { type: 'bringAllBack' }))).toEqual(span(0, 19));
  });

  it('follow the limit up and down, and pay no heed to a wrong one', () => {
    const state = start(20);
    expect(shown(act(state, setLimit(30)))).toEqual(span(0, 29));
    expect(shown(act(state, setLimit(3)))).toEqual(span(0, 2));
    for (const wrong of [0, 2.5, NaN]) {
      expect(act(state, setLimit(wrong))).toBe(state);
    }
    expect(act(state, { type: 'resetLayout' })).toMatchObject({ limit: 20 });
    const off = act(state, {
      type: 'settingsChanged',
      changed: { limit: null },
    });
    expect(shown(off)).toHaveLength(50);
  });
});

describe('"Show it"', () => {
  it('lets the node in for the last, and never for the last called', () => {
    const one = act(start(20), reveal('n30'));
    expect(shown(one)).toEqual([...span(0, 18), 'n30']);
    const two = act(one, reveal('n31'));
    expect(shown(two)).toEqual([...span(0, 17), 'n30', 'n31']);
    expect(two.called).toEqual(['n31', 'n30']);
    expect(two.notice).toBeNull();
    // They stay when it is decided anew, but not once they were hidden.
    expect(shown(act(two, setLimit(3)))).toEqual(['n0', 'n30', 'n31']);
    expect(act(two, on('hideNode', 'n30')).called).toEqual(['n31']);
  });

  it('takes nobody away while there is room', () => {
    const state = act(start(20), on('hideNode', 'n1'), reveal('n30'));
    expect(shown(state)).toEqual(['n0', ...span(2, 19), 'n30']);
    // One that was hidden needs room as well.
    const back = act(state, reveal('n1'));
    expect(shown(back)).toEqual([...span(0, 18), 'n30']);
  });

  it('ends a focus and shows the node, and spares the focused one', () => {
    const focused = act(start(2), on('focusNode', 'n13'));
    expect(shown(act(focused, reveal('n41')))).toEqual(['n13', 'n41']);
    const left = act(focused, reveal('n30'));
    expect(left.focus).toBeNull();
    expect(shown(left)).toEqual(['n0', 'n30']);
    const alone = act(start(1), on('focusNode', 'n13'));
    expect(act(alone, reveal('n41'))).toBe(alone);
  });

  it('lets a node in that waits for the filter', () => {
    const filter = without('n30');
    const waiting = then(start(20, filter), filter, reveal('n30'));
    expect(waiting.called).toEqual([]);
    const next = act(waiting, { type: 'filterChanged', committedSeq: 1 });
    expect(shown(next)).toEqual([...span(0, 18), 'n30']);
    expect(next.camera).toMatchObject({ kind: 'centre', node: 'n30' });
  });
});

describe('an expansion', () => {
  it('brings its neighbours in while there is room', () => {
    const state = act(
      start(20),
      ...span(1, 10).map((id) => on('hideNode', id)),
      on('expandNode', 'n13'),
    );
    expect(state.asking).toBeNull();
    expect(shown(state)).toEqual(['n0', ...span(11, 19), ...span(40, 49)]);
    expect(state.called).toEqual(span(40, 49));
  });

  it('asks when there is not, and alters nothing yet', () => {
    const before = start(20);
    const asked = act(before, on('expandNode', 'n13'));
    expect(asked).toEqual({ ...before, asking: 'n13' });
    expect(planExpansion(graph, asked, NO_FILTER, 'n13')).toEqual({
      comes: span(40, 49),
      fits: 10,
      hides: span(3, 12),
      asks: true,
    });
    expect(act(asked, answer('cancel'))).toEqual(before);
  });

  it('makes room, and what made it can be brought back', () => {
    const asked = act(start(20), on('expandNode', 'n13'));
    const made = act(asked, answer('makeRoom'));
    expect(shown(made)).toEqual([
      ...span(0, 2),
      ...span(13, 19),
      ...span(40, 49),
    ]);
    expect([...made.hidden]).toEqual(span(3, 12));
    expect(made.asking).toBeNull();
    const back = act(made, { type: 'bringAllBack' });
    expect(shown(back)).toEqual([...span(0, 9), ...span(40, 49)]);
  });

  it('spares the selected node, and brings in as many as find room', () => {
    // Three nodes with a single link are left, and one of them is selected.
    const asked = act(
      start(16),
      ...span(4, 12).map((id) => on('hideNode', id)),
      on('selectNode', 'n2'),
      setLimit(8),
      on('expandNode', 'n13'),
    );
    expect(shown(asked)).toEqual([...span(0, 3), ...span(13, 16)]);
    expect(planExpansion(graph, asked, NO_FILTER, 'n13')).toMatchObject({
      fits: 2,
      hides: ['n1', 'n3'],
    });
    const made = act(asked, answer('makeRoom'));
    expect(shown(made)).toEqual(['n0', 'n2', ...span(13, 16), 'n40', 'n41']);
    expect(made.over.has('n42')).toBe(true);
  });

  it('spares every one of several selected nodes', () => {
    const asked = act(start(20), on('expandNode', 'n13'));
    const state = { ...asked, selected: ['n12', 'n3'], selection: 'n3' };
    const { hides } = planExpansion(graph, state, NO_FILTER, 'n13')!;
    expect(hides).toEqual([...span(1, 2), ...span(4, 11)]);
  });

  it('waits on when nobody can make way', () => {
    const asked = act(
      start(2),
      on('focusNode', 'n0'),
      on('selectNode', 'n1'),
      on('expandNode', 'n0'),
    );
    expect(asked.asking).toBe('n0');
    expect(act(asked, answer('makeRoom'))).toBe(asked);
  });

  it('gives way to a focus, to another expansion and to any other action', () => {
    const asked = act(start(20), on('expandNode', 'n13'));
    const focused = act(asked, answer('focus'));
    expect(focused).toMatchObject({ asking: null, focus: { root: 'n13' } });
    expect(shown(focused)).toEqual(['n0', 'n13', ...span(40, 49)]);

    const both = act(start(5), reveal('n13'), on('expandNode', 'n0'));
    expect(act(both, on('expandNode', 'n13')).asking).toBe('n13');
    const cancels: ViewAction[] = [
      { type: 'dataChanged' },
      { type: 'filterChanged', committedSeq: 1 },
      { type: 'clearSelection' },
      { type: 'setNodeLabels', on: false },
      setLimit(21),
    ];
    for (const action of cancels) {
      expect(act(asked, action).asking, action.type).toBeNull();
    }
    expect(act(asked, { type: 'dismissNotice', seq: 9 })).toBe(asked);
  });
});
