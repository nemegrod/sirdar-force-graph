import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphOptions } from '../../src/core/index.js';
import { LayoutEngine } from '../../src/core/stage/layout-engine.js';
import {
  deferred,
  fakeGraph3D,
  offerWebGL2,
} from '../helpers/fake-stage-3d.js';
import { setReducedMotion, LOADED } from '../helpers/setup.js';
import {
  announced,
  at,
  closeAll,
  doubleClick,
  drag,
  hold,
  key,
  make,
  marked,
  mouse,
  names,
  node,
  open,
  pause,
  places,
  press,
  release,
  settle,
  settled,
  svg,
  tooltipLines,
  transform,
  zoomTo,
} from '../helpers/page.js';

afterEach(() => {
  closeAll();
  vi.restoreAllMocks();
});

const pinned = () => marked('is-pinned');
const selected = () => marked('is-selected');
const linkPaths = () =>
  [...document.querySelectorAll('path.sfg-link')].map((e) =>
    e.getAttribute('d'),
  );

function expectAt(name: string, [x, y]: readonly [number, number]) {
  expect(at(name)[0]).toBeCloseTo(x);
  expect(at(name)[1]).toBeCloseTo(y);
}

async function focusOn(name: string) {
  node(name).focus();
  await key('f');
  await settled();
}

const escape = () =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );

describe('dragging a node', () => {
  it('moves it with its links by the pointer distance and pins it, changing nothing else', async () => {
    await open();
    zoomTo(1);
    await press(node('Mixer'));
    const shown = names();
    const before = places();
    const links = linkPaths();
    const seen = transform();
    const [x, y] = at('Oven');
    const heat = vi.spyOn(LayoutEngine.prototype, 'heat');

    await drag('Oven', 60, -40);

    expectAt('Oven', [x + 60, y - 40]);
    expect(linkPaths()).not.toEqual(links);
    expect(pinned()).toEqual(['Oven']);
    expect(selected()).toEqual(['Mixer']);
    expect(names()).toEqual(shown);
    expect(transform()).toBe(seen);
    // Reduced motion: only the node moved, and the drop started no run.
    await pause(100);
    for (const [name, place] of before) {
      if (name !== 'Oven') expect(places().get(name)).toBe(place);
    }
    expect(heat).not.toHaveBeenCalled();
  });

  it('takes a move of 3 px as a click, and one of 4 px as a drag', async () => {
    await open();
    zoomTo(1);
    const from = at('Oven');

    await press(node('Oven'), 3);
    expectAt('Oven', from);
    expect(pinned()).toEqual([]);
    expect(selected()).toEqual(['Oven']);

    await drag('Cooler', 4, 0);
    expect(pinned()).toEqual(['Cooler']);
  });

  it('adjusts the others around the node when motion is allowed', async () => {
    setReducedMotion(false);
    await open();
    const before = places();

    hold('Mixer', 200, 150);
    await vi.waitFor(() =>
      expect(places().get('Oven')).not.toBe(before.get('Oven')),
    );
    await release(200, 150);
    expect(pinned()).toEqual(['Mixer']);
  });

  it('starts none for the press that closes a menu', async () => {
    const { graph } = await open();
    graph.open({ kind: 'menu', node: 'mixer', at: { x: 1, y: 1 } });
    await settle();
    const before = places();
    const seen = transform();

    await drag('Oven', 60, 40);

    expect(graph.state().open).toBeNull();
    expect(places()).toEqual(before);
    expect(transform()).toBe(seen);
    expect(pinned()).toEqual([]);
  });

  it('does not expand for a click followed at once by a drag', async () => {
    await open();
    await focusOn('Mixer');
    const shown = names();
    const bakery = node('Bakery');

    for (const type of ['mousedown', 'mouseup', 'click']) {
      mouse(type, bakery, 100, 100, { detail: 1 });
    }
    // No pause: the browser's click would follow the release at once.
    hold('Bakery', 60, 0);
    mouse('mouseup', window, 160, 100);
    mouse('click', bakery, 160, 100, { detail: 2 });
    mouse('dblclick', bakery, 160, 100, { detail: 2 });
    await pause(50);

    expect(names()).toEqual(shown);
    expect(pinned()).toEqual(['Bakery']);
  });
});

describe('an interrupted drag', () => {
  /** Moves the pointer on; the node must not come with it. */
  async function expectDetached(name: string) {
    const place = at(name);
    mouse('mousemove', window, 400, 300, { buttons: 1 });
    await release(300, 200);
    expectAt(name, place);
    expect(svg().classList.contains('is-dragging')).toBe(false);
  }

  it.each([
    ['unpinned', false],
    ['pinned', true],
  ])('returns an %s node on Escape and ignores the rest', async (_, pin) => {
    await open();
    zoomTo(1);
    if (pin) await drag('Oven', 30, 30);
    const from = at('Oven');

    hold('Oven', 80, 50);
    escape();
    expectAt('Oven', from);
    await expectDetached('Oven');
    expect(pinned()).toEqual(pin ? ['Oven'] : []);
  });

  it('cancels when the node is hidden', async () => {
    const { graph } = await open();
    const from = at('Oven');

    hold('Oven', 80, 50);
    graph.focus('bakery');
    await settle();
    expect(node('Oven')).toBeUndefined();
    await release(300, 200);
    graph.showFullGraph();
    await settle();

    expectAt('Oven', from);
    expect(pinned()).toEqual([]);
  });

  it.each([
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
    [
      'the release was not seen',
      () => mouse('mousemove', window, 300, 200, { buttons: 0 }),
    ],
  ])('lets go of the node when %s', async (_, interrupt) => {
    await open();
    hold('Oven', 80, 50);
    interrupt();
    await expectDetached('Oven');
  });
});

/** An application with a menu of its own, which it asks the graph to hold. */
async function openWithMenu(options: Partial<GraphOptions> = {}) {
  const asked: string[] = [];
  const made = await open({
    onNodeMenu: ({ id }, point) => {
      asked.push(id);
      made.graph.open({ kind: 'menu', node: id, at: point });
    },
    ...options,
  });
  return { ...made, asked };
}

describe('another button during a drag', () => {
  // What a browser sends is unseen; these are the orders of the platforms.
  const rightDown = () =>
    mouse('mousedown', node('Oven'), 180, 150, { buttons: 3, button: 2 });
  const rightUp = () =>
    mouse('mouseup', node('Oven'), 180, 150, { buttons: 1, button: 2 });
  const leftUp = () => mouse('mouseup', node('Oven'), 180, 150);
  const context = () =>
    expect(mouse('contextmenu', node('Oven'), 180, 150, { button: 2 })).toBe(
      false,
    );

  it.each([
    ['before both releases', [context, rightUp, leftUp]],
    ['after its own release', [rightUp, context, leftUp]],
    ['after both releases', [leftUp, rightUp, context]],
  ])(
    'drops and pins the node and asks for its menu once, contextmenu %s',
    async (_, rest) => {
      const { asked } = await openWithMenu();
      zoomTo(1);
      hold('Oven', 80, 50);
      const place = at('Oven');

      rightDown();
      await settle();
      expect(pinned()).toEqual(['Oven']);
      expect(svg().classList.contains('is-dragging')).toBe(false);
      mouse('mousemove', window, 400, 300, { buttons: 3 });
      expectAt('Oven', place);
      for (const step of rest) step();
      mouse('click', node('Oven'), 180, 150, { detail: 1 });
      await settle();

      expectAt('Oven', place);
      expect(selected()).toEqual([]);
      expect(asked).toEqual(['oven']);
    },
  );

  it('does not let a right-press between two presses expand after a drag', async () => {
    await open();
    await focusOn('Mixer');
    const shown = names();

    await drag('Bakery', 60, 0);
    mouse('mousedown', svg(), 100, 100, { buttons: 2, button: 2 });
    mouse('mouseup', svg(), 100, 100, { button: 2 });
    await press(node('Bakery'), 0, 2);
    mouse('dblclick', node('Bakery'), 100, 100, { detail: 2 });
    await pause(50);

    expect(names()).toEqual(shown);
  });
});

describe('a focus chosen during a drag', () => {
  it.each([
    ['cancelled with Escape, returns to its place before the drag', true],
    ['dropped, stays pinned where it was dropped', false],
  ])('the node, %s, on "Show full graph"', async (_, cancel) => {
    const { graph } = await open();
    zoomTo(1);
    const from = at('Oven');

    hold('Oven', 80, 50);
    expect(at('Oven')).not.toEqual(from);
    await focusOn('Mixer');
    if (cancel) escape();
    await release(80, 50);
    const dropped = at('Oven');
    graph.showFullGraph();
    await settle();

    expectAt('Oven', cancel ? from : dropped);
    if (!cancel) expect(dropped).not.toEqual(from);
    expect(pinned()).toEqual(cancel ? [] : ['Oven']);
  });
});

describe('pinning by command', () => {
  it('pins a node where it stands and changes nothing else', async () => {
    const { graph } = await open();
    graph.select('mixer');
    graph.focus('mixer');
    await settled();
    const before = places();
    const seen = transform();
    const state = graph.state();

    graph.pin('oven');
    await settled();
    expect(pinned()).toEqual(['Oven']);
    expect(places()).toEqual(before);
    expect(transform()).toBe(seen);
    expect(graph.state()).toEqual({ ...state, anyPinned: true });

    // It stays there in the runs that follow.
    graph.setRepulsion(800);
    await settled();
    expect(places().get('Oven')).toBe(before.get('Oven'));
    expect(places()).not.toEqual(before);
  });

  it('does nothing for a node that is pinned, not shown or unknown', async () => {
    const { graph } = await open();
    graph.hide('cooler');
    graph.pin('oven');
    await settled();
    const state = graph.state();
    for (const id of ['oven', 'cooler', 'nothing']) graph.pin(id);
    await settled();
    expect(graph.state()).toBe(state);
    expect(pinned()).toEqual(['Oven']);
  });

  it('does nothing before the graph is drawn', async () => {
    const { graph } = make();
    graph.pin('oven');
    await vi.waitFor(() => expect(graph.state().drawn).toBe(true), {
      timeout: 20000,
    });
    await settle();
    expect(graph.state().anyPinned).toBe(false);
  });

  it('waits for a change of the same task', async () => {
    const { graph } = await open({
      isVisible: ({ id }) => id !== 'oven',
    });
    graph.update({ isVisible: undefined });
    // Pins of the layout before go with it.
    graph.setLayout('radial');
    graph.pin('oven');
    expect(graph.state().anyPinned).toBe(false);
    await settled();
    expect(pinned()).toEqual(['Oven']);
  });

  it('gives way to a release that comes after it in the same task', async () => {
    const { graph } = await open();
    // The second waits, since the first is a change.
    graph.pin('oven');
    graph.pin('mixer');
    graph.unpinAll();
    await settled();
    expect(pinned()).toEqual([]);

    graph.select('cooler');
    graph.pin('oven');
    graph.pin('mixer');
    graph.unpin('oven');
    await settled();
    expect(pinned()).toEqual(['Mixer']);

    graph.pin('oven');
    graph.pin('cooler');
    graph.setLayout('radial');
    await settled();
    expect(pinned()).toEqual([]);
  });

  it('goes to the 2D graph while the 3D graph loads', async () => {
    offerWebGL2();
    const { module, stages } = fakeGraph3D();
    const load = deferred<typeof module>();
    const { graph } = await open({ load3D: () => load.promise });
    graph.switchTo('3d');
    graph.pin('oven');
    await settled();
    expect(graph.state().mode).toBe('loading');
    expect(pinned()).toEqual(['Oven']);

    load.resolve(module);
    await vi.waitFor(() => expect(graph.state().mode).toBe('3d'), LOADED);
    await settle();
    graph.pin('oven');
    expect(stages[0]!.pinned).toEqual(['oven']);

    // Meant for 3D, which has gone before it was carried out.
    graph.select('mixer');
    graph.pin('mixer');
    graph.switchTo('2d');
    await settled();
    expect(stages[0]!.pinned).toEqual(['oven']);
    expect(pinned()).toEqual(['Oven']);
  });

  it('leaves a node that is being dragged to its drag', async () => {
    const { graph } = await open();
    const before = at('Oven');
    hold('Oven', 40, 40);
    graph.pin('oven');
    escape();
    await release(40, 40);
    expect(pinned()).toEqual([]);
    expectAt('Oven', before);
  });
});

describe('unpinning', () => {
  it('releases every pin at once, hidden nodes included', async () => {
    const { graph } = await open();
    await drag('Oven', 150, 100);
    await drag('Spare part', -150, -100);
    const dropped = places().get('Oven');
    await focusOn('Mixer');
    expect(node('Spare part')).toBeUndefined();
    expect(graph.state().anyPinned).toBe(true);

    graph.unpinAll();
    await settled();

    expect(graph.state().anyPinned).toBe(false);
    // The layout takes the released node back.
    expect(places().get('Oven')).not.toBe(dropped);
    graph.showFullGraph();
    await settle();
    expect(pinned()).toEqual([]);
  });

  it.each([
    ['R', () => key('r')],
    ['the command', null],
  ])('%s releases one node', async (_, press) => {
    const { graph } = await open();
    await drag('Oven', 150, 100);
    await drag('Cooler', -150, 100);
    const dropped = places().get('Oven');

    node('Oven').focus();
    if (press === null) graph.unpin('oven');
    else await press();
    await settled();

    expect(pinned()).toEqual(['Cooler']);
    expect(places().get('Oven')).not.toBe(dropped);
  });
});

describe('the keyboard move', () => {
  it('picks up, moves by 10 px on screen and drops with Enter', async () => {
    await open();
    zoomTo(2);
    const [x, y] = at('Oven');
    node('Oven').focus();

    await key('m');
    expect(announced()).toBe('Picked up Oven');
    await key('ArrowRight');
    await key('ArrowRight');
    await key('ArrowDown');
    expectAt('Oven', [x + 10, y + 5]);
    await key('Enter');

    expect(announced()).toBe('Dropped Oven, pinned');
    expect(pinned()).toEqual(['Oven']);
    expectAt('Oven', [x + 10, y + 5]);
  });

  it('puts the node back on Escape, in the words of the application', async () => {
    await open({ settings: { texts: { moveCancelled: 'Avbruten' } } });
    const from = at('Oven');
    node('Oven').focus();

    await key('M');
    await key('ArrowLeft');
    await key('Escape');

    expect(announced()).toBe('Avbruten');
    expectAt('Oven', from);
    expect(pinned()).toEqual([]);
  });

  it('drops the node when focus leaves it', async () => {
    await open();
    node('Oven').focus();
    await key('m');
    await key('ArrowLeft');
    const place = at('Oven');

    node('Mixer').focus();
    await settle();

    expect(pinned()).toEqual(['Oven']);
    expectAt('Oven', place);
  });
});

describe('a pinned node', () => {
  it('says so in its name and tooltip until it is unpinned', async () => {
    await open();
    const hover = () => {
      mouse('mouseout', node('Oven'), 1, 1, { relatedTarget: svg() });
      mouse('mouseover', node('Oven'));
    };
    await drag('Oven', 60, 40);

    expect(node('Oven').getAttribute('aria-label')).toBe(
      'Oven, Machine, pinned',
    );
    hover();
    expect(tooltipLines()).toEqual(['Oven', '3 links', 'Pinned']);

    node('Oven').focus();
    await key('r');

    expect(node('Oven').getAttribute('aria-label')).toBe('Oven, Machine');
    hover();
    expect(tooltipLines()).not.toContain('Pinned');
  });

  it('keeps its place through focus, expansion and the return', async () => {
    const { graph } = await open();
    // Pinned before the focus: one that stays, one the focus hides and the
    // expansion brings back, and one that is unpinned during the focus.
    await drag('Oven', 150, 100);
    await drag('trolley', -150, -100);
    await drag('Bakery', 100, -100);
    const oven = at('Oven');
    const trolley = at('trolley');
    const bakery = at('Bakery');

    await focusOn('Mixer');
    expectAt('Oven', oven);
    expectAt('Bakery', bakery);
    await drag('Cooler', -200, 150);
    const cooler = at('Cooler');
    await doubleClick('Bakery');
    await settled();
    expectAt('trolley', trolley);
    expectAt('Oven', oven);
    expectAt('Cooler', cooler);
    expectAt('Bakery', bakery);

    node('Bakery').focus();
    await key('r');
    await settled();
    expect(at('Bakery')).not.toEqual(bakery);
    graph.showFullGraph();
    await settle();

    expectAt('Oven', oven);
    expectAt('trolley', trolley);
    expectAt('Cooler', cooler);
    expectAt('Bakery', bakery);
    expect(pinned()).toEqual(['Cooler', 'Oven', 'trolley']);
  });

  it('comes back pinned where it was after it was hidden', async () => {
    const { graph } = await open();
    await drag('Oven', 150, 100);
    const place = at('Oven');
    graph.hide('oven');
    await settled();
    expect(node('Oven')).toBeUndefined();
    graph.bringAllBack();
    await settled();
    expectAt('Oven', place);
    expect(pinned()).toEqual(['Oven']);
  });
});

describe('clicks that a gesture has used up', () => {
  type Step = () => unknown;
  const down = () =>
    mouse('mousedown', node('Oven'), 100, 100, { buttons: 3, button: 2 });
  const up = () =>
    mouse('mouseup', node('Oven'), 100, 100, { buttons: 1, button: 2 });
  const leftUp = () => {
    mouse('mouseup', node('Oven'));
    mouse('click', node('Oven'), 100, 100, { detail: 1 });
  };
  /** Past the timer up to which `d3-drag` itself takes a click away. */
  const tick = () => pause(5);

  it('ends a gesture below 4 px for another button: no drop, pin or click', async () => {
    const { asked } = await openWithMenu();
    zoomTo(1);
    const from = at('Oven');

    hold('Oven', 2, 0);
    down();
    mouse('mousemove', window, 400, 300, { buttons: 3 });
    expectAt('Oven', from);
    // The press does what it always does.
    expect(mouse('contextmenu', node('Oven'), 100, 100, { button: 2 })).toBe(
      false,
    );
    expect(asked).toEqual(['oven']);
    up();
    await tick();
    leftUp();
    await settle();

    expectAt('Oven', from);
    expect(pinned()).toEqual([]);
    expect(selected()).toEqual([]);
    // The first press closes the menu; the next click counts again.
    await press(node('Oven'));
    await press(node('Oven'));
    expect(selected()).toEqual(['Oven']);
  });

  it.each<[string, number, Step[]]>([
    ['Escape, primary released', 80, [escape, tick, leftUp]],
    ['Escape, primary released first', 80, [escape, down, leftUp, tick, up]],
    [
      'Escape, other button released first',
      80,
      [escape, down, up, tick, leftUp],
    ],
    ['Escape, unseen button released first', 80, [escape, up, tick, leftUp]],
    ['an unseen button released below 4 px', 2, [up, tick, leftUp]],
  ])('causes no click: %s', async (_, distance, steps) => {
    await open();
    zoomTo(1);
    const from = at('Oven');

    hold('Oven', distance, 0);
    for (const step of steps) await step();
    await settle();

    expectAt('Oven', from);
    expect(pinned()).toEqual([]);
    expect(selected()).toEqual([]);
  });
});
