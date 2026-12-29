import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LayoutEngine } from '../../src/core/stage/layout-engine.js';
import {
  at,
  closeAll,
  doubleClick,
  drag,
  key,
  marked,
  mouse,
  names,
  node,
  open,
  pause,
  places,
  settle,
  settled,
  svg,
  transform,
} from '../helpers/page.js';

/** The link length of the settings. */
const LINK = 80;

/** Every placing that is asked of the engine: around which node, whom. */
let placed: { around: string; ids: string[]; at: number[] }[] = [];

beforeEach(() => {
  placed = [];
  const { placeAround } = LayoutEngine.prototype;
  vi.spyOn(LayoutEngine.prototype, 'placeAround').mockImplementation(function (
    this: LayoutEngine,
    centre,
    newcomers,
  ) {
    placeAround.call(this, centre, newcomers);
    const { x, y } = this.node(centre);
    placed.push({
      around: centre,
      ids: [...newcomers].sort(),
      at: newcomers.map((id) =>
        Math.hypot(this.node(id).x - x, this.node(id).y - y),
      ),
    });
  });
});

afterEach(() => {
  closeAll();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const who = () => placed.map(({ around, ids }) => [around, ids]);

/**
 * The added nodes were placed a link's length from `by`, and after the run they
 * are apart from each other and still near it.
 */
function expectAround(by: string, added: string[]) {
  const apart = (a: string, b: string) =>
    Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);
  for (const far of placed.flatMap((p) => p.at)) expect(far).toBeCloseTo(LINK);
  for (const name of added) {
    expect(places().get(name)).not.toMatch(/NaN|Infinity/);
    expect(apart(name, by)).toBeLessThan(2.5 * LINK);
    for (const other of names()) {
      if (other !== name) expect(apart(name, other)).toBeGreaterThan(10);
    }
  }
}

function expectUnmoved(before: Map<string, string>) {
  const now = places();
  for (const [name, place] of before) {
    expect([name, now.get(name)]).toEqual([name, place]);
  }
}

async function focusOn(name: string) {
  node(name).focus();
  await key('f');
  await settled();
}

const MIXER = ['Bakery', 'Cooler', 'Machine', 'Mixer', 'Oven'];

describe('expanding a focused view', () => {
  it('double-click adds the neighbours around the node, again and again', async () => {
    const { graph } = await open();
    await focusOn('Mixer');
    // The focus began from the full graph: nothing is placed.
    expect(who()).toEqual([]);
    expect(names()).toEqual(MIXER);
    let before = places();
    let seen = transform();

    await doubleClick('Bakery');
    await settled();

    expect(names()).toEqual([...MIXER, 'Room', 'trolley'].sort());
    expect(who()).toEqual([['bakery', ['Room', 'trolley']]]);
    expectUnmoved(before);
    expectAround('Bakery', ['Room', 'trolley']);
    expect(transform()).toBe(seen);
    expect(marked('is-selected')).toEqual(['Bakery']);
    expect(marked('is-focus-root')).toEqual(['Mixer']);
    expect(graph.state()).toMatchObject({
      focus: { node: { id: 'mixer' } },
      notice: null,
    });

    placed = [];
    before = places();
    seen = transform();
    await doubleClick('Machine');
    await settled();

    const added = names().filter((name) => !before.has(name));
    expect(added).toEqual(['Packer', 'scale', 'slicer']);
    expect(who()).toEqual([['Machine', ['packer', 'scale', 'slicer']]]);
    expectUnmoved(before);
    expectAround('Machine', added);
    expect(transform()).toBe(seen);
  });

  it('E adds them from the keyboard, and the graph names the key', async () => {
    await open();
    const description = document.getElementById(
      svg().getAttribute('aria-describedby')!,
    )!;
    expect(description.textContent).toContain('E adds its neighbours');
    await focusOn('Mixer');
    node('Bakery').focus();
    await key('Enter');
    const before = places();
    const seen = transform();

    expect(await key('e')).toBe(false);
    await settled();

    expect(who()).toEqual([['bakery', ['Room', 'trolley']]]);
    expectUnmoved(before);
    expect(transform()).toBe(seen);
    expect(document.activeElement).toBe(node('Bakery'));
    expect(marked('is-selected')).toEqual(['Bakery']);
  });

  it('after a move of the focus, places what an earlier focus showed', async () => {
    await open();
    await focusOn('Mixer');

    await focusOn('Bakery');
    // The members the old view did not show, around the new root.
    expect(who()).toEqual([['bakery', ['Room', 'trolley']]]);
    expect(names()).toEqual(['Bakery', 'Mixer', 'Room', 'trolley']);

    placed = [];
    const before = places();
    const seen = transform();
    await doubleClick('Mixer');
    await settled();

    expect(who()).toEqual([['mixer', ['Machine', 'cooler', 'oven']]]);
    expectUnmoved(before);
    expectAround('Mixer', ['Cooler', 'Machine', 'Oven']);
    expect(transform()).toBe(seen);
  });

  it('choosing the focused node again removes the additions and places none', async () => {
    await open();
    await focusOn('Mixer');

    // No member leaves: no run, so nothing moves.
    let before = places();
    await focusOn('Mixer');
    expectUnmoved(before);

    await doubleClick('Bakery');
    await settled();
    placed = [];
    await focusOn('Mixer');

    expect(names()).toEqual(MIXER);
    expect(who()).toEqual([]);

    before = places();
    await doubleClick('Bakery');
    await settled();
    expect(who()).toEqual([['bakery', ['Room', 'trolley']]]);
    expectUnmoved(before);
  });

  it.each(['force', 'radial'] as const)(
    '"Show full graph" restores places and camera and focuses the root, in %s',
    async (kind) => {
      const { graph } = await open({ settings: { layout: { kind } } });
      graph.zoomIn();
      const before = places();
      const seen = transform();

      await focusOn('Mixer');
      await doubleClick('Bakery');
      await settled();
      await focusOn('Bakery');
      await doubleClick('Mixer');
      await settled();
      // As the button that is gone with its own press leaves it.
      (document.activeElement as SVGElement).blur();
      graph.showFullGraph();
      await settled();

      expect(places()).toEqual(before);
      expect(transform()).toBe(seen);
      // The node last focused on, not the first one.
      expect(document.activeElement).toBe(node('Bakery'));
    },
  );

  it('leaves keyboard focus where it is after Escape on the graph', async () => {
    const { graph } = await open();
    await focusOn('Mixer');
    node('Oven').focus();

    await key('Escape');

    expect(graph.state().focus).toBeNull();
    expect(document.activeElement).toBe(node('Oven'));
  });

  it('does not expand for a pan or a drag that ends as a double-click', async () => {
    await open();
    await focusOn('Mixer');
    const target = node('Bakery');
    mouse('click', target, 100, 100, { detail: 1 });
    let seen = transform();

    mouse('mousedown', svg(), 100, 100, { buttons: 1 });
    mouse('mousemove', window, 160, 100, { buttons: 1 });
    mouse('mouseup', window, 160, 100);
    // `d3-zoom` takes this click away; the browser still sends `dblclick`.
    mouse('click', target, 160, 100, { detail: 2 });
    mouse('dblclick', target, 160, 100, { detail: 2 });
    await pause(50);

    expect(transform()).not.toBe(seen);
    expect(names()).toEqual(MIXER);

    seen = transform();
    const from = at('Bakery');
    await drag('Bakery', 60, 0);
    mouse('dblclick', target, 160, 100, { detail: 2 });
    await pause(50);

    expect(at('Bakery')).not.toEqual(from);
    expect(transform()).toBe(seen);
    expect(names()).toEqual(MIXER);
    expect(who()).toEqual([]);
  });

  it('tells why nothing was added, each time anew', async () => {
    const { graph } = await open();
    const seen = transform();
    const before = places();

    await doubleClick('Mixer');
    const first = graph.state().notice;
    expect(first).toEqual({ seq: 1, kind: 'expanded', away: 0 });
    await doubleClick('Mixer');
    expect(graph.state().notice).toEqual({ ...first, seq: 2 });
    expect(places()).toEqual(before);
    expect(transform()).toBe(seen);
  });
});

describe('neighbours that the filter keeps away', () => {
  it('are counted, and placed when they are allowed', async () => {
    const { graph } = await open({
      isVisible: ({ shape }) => shape !== 'square',
    });
    graph.focus('mixer');
    await settled();
    placed = [];
    const before = places();

    // trolley appears, Room stays away: no notice.
    await doubleClick('Bakery');
    await settled();
    expect(names()).toEqual(['Bakery', 'Cooler', 'Mixer', 'Oven', 'trolley']);
    expect(who()).toEqual([['bakery', ['trolley']]]);
    expectUnmoved(before);
    expect(graph.state()).toMatchObject({
      notice: null,
      focus: { filteredMembers: 2 },
    });

    placed = [];
    const grown = places();
    const seen = transform();
    graph.update({ isVisible: undefined });
    await settled();

    // Room is new around the node expanded, Machine around the root.
    expect(who().sort()).toEqual([
      ['bakery', ['Room']],
      ['mixer', ['Machine']],
    ]);
    expectUnmoved(grown);
    expect(transform()).toBe(seen);
    expect(graph.state().focus?.filteredMembers).toBe(0);
  });

  it('are told of for 3 seconds, a newer notice anew', async () => {
    const { graph } = await open({
      isVisible: ({ shape }) => shape !== 'square',
    });
    vi.useFakeTimers();
    const away = () => {
      const { notice } = graph.state();
      return notice?.kind === 'expanded' ? notice.away : null;
    };

    // Two neighbours of the packer are kept away.
    graph.expand('packer');
    expect(away()).toBe(2);
    vi.advanceTimersByTime(2000);
    graph.expand('mixer');
    expect(away()).toBe(1);
    vi.advanceTimersByTime(2999);
    expect(away()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(away()).toBeNull();

    // The number starts again after a dismissed notice; so must the time.
    graph.expand('mixer');
    vi.advanceTimersByTime(3000);
    expect(away()).toBeNull();
    await settle();
  });
});
