/** The switch between the 2D and the 3D graph. */
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Stage3DController } from '../../src/3d/controller-3d.js';
import { project } from '../../src/3d/viewpoint.js';
import type { Load3D } from '../../src/core/index.js';
import type { ForceGraphProps } from '../../src/react/index.js';
import {
  deferred,
  fakeGraph3D,
  frame,
  offerWebGL2,
  pointOnBody,
  recordedGraph3D,
} from '../helpers/fake-stage-3d.js';
import type { FakePicture, FakeStage } from '../helpers/fake-stage-3d.js';
import {
  announced,
  marked,
  names as labels,
  node,
  numbers,
  pause,
  places,
  svg,
  transform as camera,
} from '../helpers/page.js';
import { bakery } from '../helpers/graphs.js';
import { flush, show } from '../helpers/react.js';
import { setReducedMotion, LOADED } from '../helpers/setup.js';
import {
  focusAsByKeyboard,
  isUnavailable,
  layoutButton,
  settingsDialog,
  viewButton,
} from '../helpers/view-card.js';

const pinned = () => marked('is-pinned');
const toggle = () => viewButton('3D view');
const pressed = () => toggle().getAttribute('aria-pressed') === 'true';
const notice = () => document.querySelector('.sfg-view-notice')!;
const host = () => document.querySelector<HTMLDivElement>('.sfg-3d');
const description = (element: Element) => {
  const id = element.getAttribute('aria-describedby');
  return id === null ? null : document.getElementById(id)!.textContent;
};
const graphOf = (stage: FakeStage) => stage.inputs.at(-1)!.graph;
/** The labels of the nodes that a 3D stage was last told to show. */
const shownIn3D = (stage: FakeStage) =>
  [...stage.inputs.at(-1)!.view.shownNodes]
    .map((id) => graphOf(stage).nodes.get(id)!.label)
    .sort();

function mouse(
  type: 'mousedown' | 'mousemove' | 'mouseup',
  target: Element,
  x: number,
  y: number,
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: type === 'mouseup' ? 0 : 1,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'view', { value: window });
  fireEvent(target, event);
}

/** Drags a node, which pins it. */
async function pin(name: string) {
  mouse('mousedown', node(name), 100, 100);
  mouse('mousemove', document.body, 160, 60);
  mouse('mouseup', document.body, 160, 60);
  await pause(5);
  await flush();
}

async function key(name: string, on: string) {
  act(() => node(on).focus());
  fireEvent.keyDown(node(on), { key: name });
  await flush();
}

const consoleError = vi.fn<typeof console.error>();

beforeEach(() => {
  consoleError.mockReset();
  vi.spyOn(console, 'error').mockImplementation(consoleError);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

let page: Awaited<ReturnType<typeof show>>;

async function open(load3D: Load3D, props: Partial<ForceGraphProps> = {}) {
  offerWebGL2();
  page = await show({ load3D, ...props });
  return userEvent.setup();
}

/** Presses "3D view" and waits until that is told and drawn. */
async function press3D() {
  fireEvent.click(toggle());
  await flush();
}

/** Presses "3D view" and waits for the other graph. */
async function to3D() {
  await press3D();
  expect(pressed()).toBe(true);
}

const to2D = press3D;

describe('the switch and back', () => {
  it('stands between "Unpin all" and "Settings" and is off at load', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D);

    const names = [...document.querySelectorAll('.sfg-view-card button')].map(
      (button) => button.getAttribute('aria-label'),
    );
    expect(names.slice(4, 7)).toEqual(['Unpin all', '3D view', 'Settings']);
    expect(pressed()).toBe(false);
    expect(host()).toBeNull();
    expect(load3D).not.toHaveBeenCalled();
  });

  it('keeps the 2D places, pins, camera and view, and hands 3D the places', async () => {
    const { load3D, stages } = fakeGraph3D();
    const user = await open(load3D);
    await pin('Oven');
    fireEvent.click(node('Mixer'), { detail: 1 });
    await flush();
    fireEvent.wheel(svg(), { deltaY: -100, clientX: 200, clientY: 150 });
    const before = { places: places(), camera: camera() };

    toggle().focus();
    await user.keyboard('{Enter}');
    await flush();
    expect(pressed()).toBe(true);

    expect(document.activeElement).toBe(toggle());
    expect(announced()).toBe('3D graph shown');
    expect(svg().classList).toContain('is-away');
    const stage = stages[0]!;
    expect(stage.host).toBe(host());
    for (const id of graphOf(stage).nodes.keys()) {
      const [x, y] = numbers(
        before.places.get(graphOf(stage).nodes.get(id)!.label)!,
      );
      expect(stage.places.get(id)!.x).toBeCloseTo(x!);
      expect(stage.places.get(id)!.y).toBeCloseTo(y!);
    }
    const input = stage.inputs.at(-1)!;
    expect(shownIn3D(stage)).toEqual(labels());
    expect(graphOf(stage).nodes.get(input.state.selection!)!.label).toBe(
      'Mixer',
    );
    expect(input.state.pins.size).toBe(1);

    // The view buttons reach the 3D stage and leave the 2D camera alone.
    for (const name of ['Zoom in', 'Zoom out', 'Fit', 'Centre view']) {
      fireEvent.click(viewButton(name));
    }
    for (const call of Object.values(stage.handle)) {
      expect(call).toHaveBeenCalledOnce();
    }

    await user.keyboard(' ');
    await flush();

    expect(pressed()).toBe(false);
    expect(document.activeElement).toBe(toggle());
    expect(stage.destroyed).toBe(true);
    expect(host()).toBeNull();
    expect(announced()).toBe('2D graph shown');
    expect(svg().classList).not.toContain('is-away');
    expect(places()).toEqual(before.places);
    expect(camera()).toBe(before.camera);
    expect(pinned()).toEqual(['Oven']);
    expect(consoleError).not.toHaveBeenCalled();

    // Nothing of the earlier stay is kept: a new stage, and the same view.
    await to3D();
    expect(stages).toHaveLength(2);
    expect(stages[1]!.inputs.at(-1)!.state).toBe(input.state);
  });

  it('makes the layout menu unavailable in 3D, and "Unpin all" without a 3D pin', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D);
    await pin('Oven');
    expect(isUnavailable(viewButton('Unpin all'))).toBe(false);

    await to3D();

    for (const [button, reason] of [
      [viewButton('Unpin all'), 'No node is pinned'],
      [layoutButton(), 'For the 2D graph only: 3D has the force layout'],
    ] as const) {
      expect(isUnavailable(button)).toBe(true);
      expect(description(button)).toBe(reason);
    }
    expect(layoutButton().getAttribute('aria-label')).toBe('Layout: Force');
    fireEvent.click(layoutButton());
    expect(screen.queryByRole('menu')).toBeNull();

    await to2D();
    expect(isUnavailable(viewButton('Unpin all'))).toBe(false);
    expect(isUnavailable(layoutButton())).toBe(false);
  });

  it('hands 3D the same view for a focus, hidden and removed', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);

    await key('f', 'Mixer');
    await to3D();
    const stage = stages[0]!;
    expect(stage.inputs.at(-1)!.state.focus).not.toBeNull();
    expect(shownIn3D(stage)).toEqual(labels());
    expect(shownIn3D(stage).length).toBeLessThan(graphOf(stage).nodes.size);

    // Changes made while in 3D are in the 2D elements afterwards.
    const id = (name: string) =>
      [...graphOf(stage).nodes.values()].find((n) => n.label === name)!.id;
    for (const action of [
      { type: 'showFullGraph' },
      { type: 'collapseNode', node: id('Mixer') },
      { type: 'hideNode', node: id('Oven') },
      { type: 'removeNode', node: id('Cooler') },
    ] as const) {
      stage.callbacks.dispatch(action);
    }
    await flush();
    const inThreeD = shownIn3D(stage);
    expect(inThreeD).not.toContain('Oven');
    expect(inThreeD).not.toContain('Cooler');

    await to2D();
    expect(labels()).toEqual(inThreeD);
  });

  it('shows the card of an empty view over the 3D graph', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    await to3D();
    const stage = stages[0]!;

    await page.set({ isVisible: () => false });

    expect(shownIn3D(stage)).toEqual([]);
    expect(stage.inputs.at(-1)!.view.message).toBe('nothingShown');
    expect(
      document.querySelector('.sfg-message-card')?.textContent,
    ).toBeTruthy();
    expect(pressed()).toBe(true);
  });

  it('closes a node menu and leaves the settings open', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D);

    fireEvent.contextMenu(node('Mixer'), { clientX: 100, clientY: 100 });
    await flush();
    expect(screen.getByRole('menu')).toBeTruthy();
    await to3D();
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(viewButton('Settings'));
    await flush();
    await to2D();
    expect(settingsDialog()).not.toBeNull();
  });
});

describe('loading', () => {
  it('keeps 2D usable, gives up on a second press and holds what changed', async () => {
    const { load3D, stages, module } = fakeGraph3D();
    const first = deferred<typeof module>();
    load3D.mockReturnValue(first.promise);
    await open(load3D);

    await press3D();

    expect(notice().getAttribute('role')).toBe('status');
    expect(notice().textContent).toBe('Loading 3D…');
    expect(pressed()).toBe(false);
    expect(description(toggle())).toBe(
      'Loading 3D. Press again to stay in 2D.',
    );
    fireEvent.click(node('Mixer'), { detail: 1 });
    await flush();
    expect(node('Mixer').classList).toContain('is-selected');

    await press3D();
    expect(notice().textContent).toBe('');

    // A third asks for the switch again, which needs no other load.
    await press3D();
    await key('h', 'Oven');
    await press3D();
    first.resolve(module);
    await flush();
    expect(pressed()).toBe(false);
    expect(stages).toHaveLength(0);

    await press3D();
    expect(load3D).toHaveBeenCalledOnce();

    expect(pressed()).toBe(true);
    expect(shownIn3D(stages[0]!)).not.toContain('Oven');
    expect(notice().textContent).toBe('');
  });

  it('waits for a held pointer button, and moves focus to the 3D graph', async () => {
    const { load3D, module } = fakeGraph3D();
    const load = deferred<typeof module>();
    load3D.mockReturnValue(load.promise);
    await open(load3D);
    await press3D();
    act(() => node('Mixer').focus());

    fireEvent.pointerDown(document.body);
    load.resolve(module);
    await flush();
    expect(pressed()).toBe(false);

    fireEvent.pointerUp(document.body);
    await waitFor(() => expect(pressed()).toBe(true), LOADED);
    expect(document.activeElement).toBe(host());
  });
});

describe('what was going on in 2D', () => {
  it('drops a picked-up node and its tooltip at the switch', async () => {
    const { load3D, module } = fakeGraph3D();
    const load = deferred<typeof module>();
    load3D.mockReturnValue(load.promise);
    await open(load3D);
    await press3D();
    act(() => node('Oven').focus());
    fireEvent.keyDown(node('Oven'), { key: 'm' });
    const picked = announced();
    fireEvent.mouseMove(node('Mixer'));
    await waitFor(() =>
      expect(document.querySelector('.sfg-tooltip')).not.toBeNull(),
    );

    load.resolve(module);
    await flush();

    expect(picked).toContain('Oven');
    expect(document.querySelector('.sfg-tooltip')).toBeNull();
    await to2D();
    const before = places();
    act(() => node('Oven').focus());
    fireEvent.keyDown(node('Oven'), { key: 'ArrowRight' });
    // Not picked up any more: the arrow moves focus, not the node.
    expect(places()).toEqual(before);
  });
});

describe('when 3D cannot be shown', () => {
  const dismiss = () => screen.getByRole('button', { name: 'Dismiss message' });

  it('says that there is no WebGL 2 and fetches no code', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D);
    offerWebGL2(false);
    const before = places();

    await press3D();

    expect(notice().textContent).toContain('no 3D graphics (WebGL 2)');
    expect(load3D).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(pressed()).toBe(false);
    expect(places()).toEqual(before);
    fireEvent.click(dismiss());
    await flush();
    expect(notice().textContent).toBe('');
    expect(document.activeElement).toBe(toggle());
  });

  it('offers the action of the application when the load fails, and tries again', async () => {
    const onPress = vi.fn();
    const { load3D } = fakeGraph3D();
    load3D.mockRejectedValueOnce(new Error('gone'));
    await open(load3D, {
      notLoadedAction: { label: 'Reload page', onPress },
    });

    await press3D();

    await waitFor(
      () => expect(notice().textContent).toContain('3D could not be loaded'),
      LOADED,
    );
    expect(notice().textContent).not.toContain('gone');
    expect(consoleError).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(onPress).toHaveBeenCalledOnce();
    expect(dismiss()).toBeTruthy();

    await to3D();
    expect(notice().textContent).toBe('');
  });

  it('stays in 2D when the stage fails while it is made', async () => {
    const { load3D } = fakeGraph3D();
    load3D.mockResolvedValue({
      createStage3D: () => {
        throw new Error('no context');
      },
    });
    await open(load3D);
    const before = { places: places(), camera: camera() };

    await press3D();

    await waitFor(
      () => expect(notice().textContent).toContain('3D could not be loaded'),
      LOADED,
    );
    expect(pressed()).toBe(false);
    expect(host()).toBeNull();
    expect(svg().classList).not.toContain('is-away');
    expect({ places: places(), camera: camera() }).toEqual(before);
    expect(consoleError).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('returns to 2D when the drawing is lost, and can switch again', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    fireEvent.click(node('Mixer'), { detail: 1 });
    await flush();
    const before = { places: places(), camera: camera() };
    await to3D();
    act(() => host()!.focus());

    stages[0]!.callbacks.fail(new Error('lost'));
    await flush();

    expect(pressed()).toBe(false);
    expect(stages[0]!.destroyed).toBe(true);
    expect(notice().textContent).toContain('The 3D drawing stopped working');
    expect({ places: places(), camera: camera() }).toEqual(before);
    expect(node('Mixer').classList).toContain('is-selected');
    expect(svg().contains(document.activeElement)).toBe(true);
    expect(consoleError).toHaveBeenCalledOnce();

    await to3D();
    expect(stages).toHaveLength(2);
  });
});

describe('the load', () => {
  it('asks for WebGL 2 before each switch and for the code once', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D);
    const getContext = offerWebGL2();

    await to3D();
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(getContext.mock.invocationCallOrder[0]).toBeLessThan(
      load3D.mock.invocationCallOrder[0]!,
    );
    await to2D();
    await to3D();
    expect(getContext).toHaveBeenCalledTimes(2);
    expect(load3D).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'throws',
      () => {
        throw new Error('no such file');
      },
    ],
    ['gives another module', () => Promise.resolve({} as never)],
  ])('has failed when load3D %s', async (_, load3D) => {
    await open(load3D);
    await press3D();
    expect(pressed()).toBe(false);
    expect(page.graph.state().notice3D).toBe('notLoaded');
    expect(consoleError).toHaveBeenCalledOnce();

    page.graph.dismissNotice3D();
    await flush();
    expect(notice().textContent).toBe('');
  });

  it('is not offered without load3D, nor asked for by a command', async () => {
    offerWebGL2();
    page = await show();
    expect(screen.queryByRole('button', { name: '3D view' })).toBeNull();
    page.graph.switchTo('3d');
    await flush();
    expect(page.graph.state()).toMatchObject({ mode: '2d', can3D: false });
  });

  it('follows the commands of the handle and tells the mode', async () => {
    const { load3D, module } = fakeGraph3D();
    const load = deferred<typeof module>();
    load3D.mockReturnValue(load.promise);
    await open(load3D);
    const { graph } = page;
    graph.switchTo('3d');
    graph.switchTo('3d');
    expect(graph.state().mode).toBe('loading');
    load.resolve(module);
    await flush();
    expect(graph.state()).toMatchObject({ mode: '3d', used3D: false });
    act(() => graph.takeFocus());
    expect(document.activeElement).toBe(host());
    graph.switchTo('2d');
    await flush();
    expect(graph.state().mode).toBe('2d');
    expect(svg().contains(document.activeElement)).toBe(true);
  });
});

describe('the gesture hint', () => {
  const LINES = [
    'Drag to turn · Drag a node to move it',
    'Shift-drag or two fingers: pan · Scroll or pinch: zoom',
    'Right-click or long press a node for menu',
  ];
  const hint = () => document.querySelector('.sfg-gesture-hint');
  const lines = () =>
    [...(hint()?.children ?? [])].map((line) => line.textContent);
  const tooltip = () =>
    [...(screen.queryByRole('tooltip')?.children ?? [])].map(
      (line) => line.textContent,
    );
  const use = async (stage: FakeStage) => {
    stage.callbacks.onUsed();
    await flush();
  };
  /** The application's filter: nothing or all is shown. */
  const showAll = (on: boolean) => page.set({ isVisible: () => on });

  it('shows once 3D is there until the first use, and not in 2D', async () => {
    const { load3D, stages, module } = fakeGraph3D();
    const first = deferred<typeof module>();
    load3D.mockReturnValue(first.promise);
    await open(load3D);
    expect(hint()).toBeNull();

    await press3D();
    expect(notice().textContent).toBe('Loading 3D…');
    expect(hint()).toBeNull();
    first.resolve(module);
    await flush();
    expect(pressed()).toBe(true);

    expect(lines()).toEqual(LINES);
    expect(hint()!.getAttribute('aria-hidden')).toBe('true');
    expect(hint()!.hasAttribute('tabindex')).toBe(false);
    expect(announced()).toBe('3D graph shown');

    await to2D();
    expect(hint()).toBeNull();
    await to3D();
    expect(lines()).toEqual(LINES);

    await use(stages.at(-1)!);
    expect(hint()).toBeNull();
    await use(stages.at(-1)!);
    expect(hint()).toBeNull();
    // The report of a use makes no new stage.
    expect(stages).toHaveLength(2);

    await to2D();
    await to3D();
    expect(hint()).toBeNull();
  });

  it('gives way to the empty-state card and is back while unused', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    await to3D();
    const stage = stages[0]!;

    await showAll(false);
    expect(document.querySelector('.sfg-message-card')).not.toBeNull();
    expect(hint()).toBeNull();

    await showAll(true);
    expect(document.querySelector('.sfg-message-card')).toBeNull();
    expect(lines()).toEqual(LINES);

    await use(stage);
    await showAll(false);
    await showAll(true);
    expect(hint()).toBeNull();
  });

  it('stands in the middle of the free region of its appearance', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D, { settings: { insets: { top: 50, bottom: 30 } } });
    await to3D();
    const offset = () =>
      (hint() as HTMLElement).style.getPropertyValue('--sfgi-hint-offset');
    // Between 50 + 12 px and 30 + 88 px, where the search box is.
    expect(offset()).toBe('-28px');
    await page.set({ settings: { insets: { top: 200 } } });
    expect(offset()).toBe('-28px');
  });

  it.each([
    ['an element', <p key="own">Own message</p>, false],
    ['a text', 'Own message', false],
    ['null', null, true],
    ['false', false, true],
  ])('with %s as the message of the application', async (_, message, shows) => {
    const { load3D } = fakeGraph3D();
    await open(load3D, { message });
    await to3D();
    expect(hint() !== null).toBe(shows);
    await page.set({ message: undefined });
    expect(hint()).not.toBeNull();
  });

  it('is absent beside a view notice', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    await to3D();

    stages[0]!.callbacks.fail(new Error('lost'));
    await flush();

    expect(notice().textContent).toContain('The 3D drawing stopped working');
    expect(hint()).toBeNull();
  });

  it('is left out with `gestureHint` false, but not from the tooltip', async () => {
    const { load3D } = fakeGraph3D();
    await open(load3D, { gestureHint: false });
    focusAsByKeyboard();
    await to3D();

    expect(hint()).toBeNull();
    act(() => toggle().blur());
    act(() => toggle().focus());
    expect(tooltip()).toEqual(['3D view', ...LINES]);
  });

  it('leaves the lines in the tooltip of "3D view" in 3D only', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    focusAsByKeyboard();
    const tooltipNow = () => {
      act(() => toggle().blur());
      act(() => toggle().focus());
      return tooltip();
    };
    const unchanged = () => {
      expect(toggle().getAttribute('aria-label')).toBe('3D view');
      expect(description(toggle())).toBeNull();
    };

    expect(tooltipNow()).toEqual(['3D view']);
    unchanged();

    await to3D();
    expect(tooltipNow()).toEqual(['3D view', ...LINES]);
    unchanged();

    await use(stages[0]!);
    expect(hint()).toBeNull();
    expect(tooltipNow()).toEqual(['3D view', ...LINES]);
    unchanged();

    await to2D();
    expect(tooltipNow()).toEqual(['3D view']);
    unchanged();
  });
});

describe('the 3D stage, with its picture recorded', () => {
  /** A pointer or wheel event on the 3D graph. */
  const on3D = (
    type: 'pointerDown' | 'pointerMove' | 'pointerUp',
    x: number,
    y: number,
    init: PointerEventInit = {},
  ) =>
    fireEvent[type](host()!, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerUp' ? 0 : 1,
      clientX: x,
      clientY: y,
      ...init,
    });

  const last = (picture: FakePicture) => picture.scenes.at(-1)!;
  async function enter() {
    const recorded = recordedGraph3D();
    await open(recorded.load3D);
    await to3D();
    await frame();
    return { ...recorded, picture: recorded.pictures[0]! };
  }

  async function drag(
    picture: FakePicture,
    dx: number,
    dy: number,
    init: PointerEventInit = {},
  ) {
    on3D('pointerDown', 100, 100, init);
    on3D('pointerMove', 100 + dx, 100 + dy, init);
    on3D('pointerUp', 100 + dx, 100 + dy, init);
    await frame();
    return last(picture).view;
  }

  it('draws spheres and cubes and 1 px lines with cones', async () => {
    const update = vi.spyOn(Stage3DController.prototype, 'update');
    const { picture } = await enter();
    const { graph, view } = update.mock.calls.at(-1)![0];
    const scene = last(picture);

    const shown = [...view.shownNodes].map((id) => graph.nodes.get(id)!);
    expect(
      scene.bodies.map(({ square, radius }) => ({ square, radius })),
    ).toEqual(shown.map(({ square, radius }) => ({ square, radius })));
    // The bakery has filled heads only: one strip and one cone each.
    const links = view.shownLinks;
    expect(scene.strips).toHaveLength(links.length);
    expect(scene.cones).toHaveLength(links.length);
    expect(picture.rooms).toEqual([
      { bodies: shown.length, cones: links.length },
    ]);
    const at = new Map(shown.map(({ id }, i) => [id, scene.bodies[i]!.at]));
    scene.strips.forEach((strip, i) => {
      const { source, target, bend } = links[i]!;
      const loop = source === target;
      const straight = !loop && bend.count === 1;
      expect([strip.width, strip.dash, strip.points.length]).toEqual([
        1,
        null,
        loop ? 25 : straight ? 2 : 17,
      ]);
      if (loop) return;
      const [from, to] = [source, target].map((id) =>
        project(at.get(id)!, scene.view, scene.frame),
      );
      const [first, last] = [strip.points[0]!, strip.points.at(-1)!];
      expect(first.x).toBeCloseTo(from!.x);
      expect(first.y).toBeCloseTo(from!.y);
      // It stops short of the middle of the target, at the cone.
      expect(Math.hypot(last.x - to!.x, last.y - to!.y)).toBeGreaterThan(3);
    });
    // Reduced motion: drawn settled, so already with depth, from the front.
    const depths = scene.bodies.map(({ at }) => at.z);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(60);
    expect(scene.view.turn.w).toBeCloseTo(1);
    expect(scene.view.k).toBeLessThanOrEqual(1.5);
  });

  it('is a named tab stop and turns, pans and zooms with the pointer', async () => {
    const { picture } = await enter();
    const element = host()!;
    expect(element.getAttribute('role')).toBe('application');
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(element.getAttribute('aria-label')).toBe('Graph, 3D');

    // At rest nothing is drawn; 3 px is no gesture.
    const drawn = picture.scenes.length;
    const first = last(picture).view;
    await drag(picture, 3, 0);
    expect(picture.scenes).toHaveLength(drawn);

    const turned = await drag(picture, 50, 0);
    expect(turned.turn.angleTo(first.turn)).toBeCloseTo((20 * Math.PI) / 180);
    expect([turned.k, turned.centre]).toEqual([first.k, first.centre]);
    const count = picture.scenes.length;
    await frame();
    expect(picture.scenes).toHaveLength(count);

    for (const init of [{ shiftKey: true }, { button: 1, buttons: 4 }]) {
      const before = last(picture).view;
      const panned = await drag(picture, 40, 30, init);
      expect(panned.turn).toBe(before.turn);
      expect(panned.centre.distanceTo(before.centre)).toBeCloseTo(50 / first.k);
    }

    const wheel = (deltaY: number) =>
      fireEvent.wheel(element, { deltaY, clientX: 300, clientY: 200 });
    // False: the event is cancelled, so the page neither zooms nor scrolls.
    expect(wheel(-100)).toBe(false);
    await frame();
    expect(last(picture).view.k).toBeGreaterThan(first.k);
    wheel(-100_000);
    await frame();
    expect(last(picture).view.k).toBe(4);
    expect(isUnavailable(viewButton('Zoom in'))).toBe(true);
    wheel(100_000);
    await frame();
    expect(last(picture).view.k).toBe(0.2);
    expect(isUnavailable(viewButton('Zoom out'))).toBe(true);
    expect(isUnavailable(viewButton('Zoom in'))).toBe(false);

    expect(fireEvent.contextMenu(element)).toBe(false);
  });

  it('acts on the view buttons and leaves the view on a filter change', async () => {
    const { picture } = await enter();
    const turned = await drag(picture, 80, 20);

    fireEvent.click(viewButton('Zoom in'));
    await frame();
    expect(last(picture).view.k).toBeCloseTo(turned.k * 1.25);
    await drag(picture, 100, 100, { shiftKey: true });
    fireEvent.click(viewButton('Centre view'));
    await frame();
    const centred = last(picture).view;
    expect(centred.k).toBeCloseTo(turned.k * 1.25);
    fireEvent.click(viewButton('Fit'));
    await frame();
    expect(last(picture).view.k).toBeCloseTo(turned.k, 1);
    expect(last(picture).view.turn).toBe(turned.turn);

    // A filter change leaves the viewpoint.
    const before = last(picture).view;
    await page.set({ isVisible: ({ shape }) => shape !== 'square' });
    await frame();
    expect(last(picture).view).toEqual(before);
  });

  it('takes a slider at once, and the focus when a pressed control has gone', async () => {
    const recorded = recordedGraph3D();
    const user = await open(recorded.load3D);
    await key('f', 'Mixer');
    await to3D();
    await frame();
    const picture = recorded.pictures[0]!;
    const turned = await drag(picture, 60, 0);
    const few = last(picture).bodies.length;

    await user.click(screen.getByRole('button', { name: 'Show full graph' }));
    await frame();

    expect(last(picture).bodies.length).toBeGreaterThan(few);
    expect(last(picture).view.turn).toBe(turned.turn);
    expect(document.activeElement).toBe(host());

    const at = () => last(picture).bodies.map((body) => body.at.toArray());
    const before = at();
    page.graph.setLinkDistance(200);
    await frame();
    expect(at()).not.toEqual(before);
  });

  it('centres a node and keeps the direction', async () => {
    const recorded = recordedGraph3D();
    await open(recorded.load3D);
    await to3D();
    await frame();
    const picture = recorded.pictures[0]!;
    const turned = await drag(picture, 60, 30);

    page.graph.centre('bakery');
    await frame();

    const { view, frame: at, bodies } = last(picture);
    expect(view.turn).toBe(turned.turn);
    expect(view.k).toBe(turned.k);
    expect(view.centre).not.toEqual(turned.centre);
    expect(
      bodies.some((body) => {
        const { x, y } = project(body.at, view, at);
        return Math.hypot(x - at.middle.x, y - at.middle.y) < 1e-6;
      }),
    ).toBe(true);
  });

  it('follows a settling layout until the user presses', async () => {
    setReducedMotion(false);
    const { picture } = await enter();
    const views = () => last(picture).view;

    const following = views();
    await act(() => pause(300));
    expect(views().centre).not.toEqual(following.centre);

    on3D('pointerDown', 100, 100);
    on3D('pointerUp', 100, 100);
    await frame();
    const held = views();
    const drawn = picture.scenes.length;
    await act(() => pause(300));
    expect(picture.scenes.length).toBeGreaterThan(drawn);
    expect(views()).toEqual(held);
  });

  it('leaves the host empty and draws no more after the switch back', async () => {
    const { picture } = await enter();
    const element = host()!;

    await to2D();

    expect(picture.disposed).toBe(true);
    expect(element.childElementCount).toBe(0);
    for (const name of ['tabindex', 'role', 'aria-label']) {
      expect(element.hasAttribute(name), name).toBe(false);
    }
    const count = picture.scenes.length;
    await frame();
    expect(picture.scenes).toHaveLength(count);
  });

  it('returns to 2D when the picture reports its loss', async () => {
    const { picture } = await enter();

    picture.lose(new Error('context lost'));
    await flush();

    expect(pressed()).toBe(false);
    expect(picture.disposed).toBe(true);
    expect(notice().textContent).toContain('The 3D drawing stopped working');
    expect(consoleError).toHaveBeenCalledOnce();
  });
});

describe('the node menu chosen in 3D', () => {
  /** The real 3D stage, whose inputs are watched. */
  async function app() {
    const recorded = recordedGraph3D();
    const update = vi.spyOn(Stage3DController.prototype, 'update');
    const user = await open(recorded.load3D);
    const input = () => update.mock.calls.at(-1)![0];
    const graph = () => input().graph;
    /** The nodes the 3D stage was last told to show. */
    const in3D = () =>
      [...input().view.shownNodes]
        .map((id) => graph().nodes.get(id)!.label)
        .sort();
    const picture = () => recorded.pictures.at(-1)!;
    const at = (name: string) => {
      const index = [...input().view.shownNodes].findIndex(
        (id) => graph().nodes.get(id)!.label === name,
      );
      expect(index, name).toBeGreaterThanOrEqual(0);
      return pointOnBody(picture(), index);
    };
    const enter = async () => {
      await to3D();
      await frame();
    };
    /** A right click on the sphere or cube of a node. */
    const menuOf = async (name: string) => {
      const point = at(name);
      fireEvent.pointerDown(host()!, { ...point, button: 2, buttons: 2 });
      fireEvent.contextMenu(host()!, { ...point, button: 2 });
      fireEvent.pointerUp(host()!, { ...point, button: 2, buttons: 0 });
      await flush();
      expect(screen.getByRole('menu').getAttribute('aria-label')).toBe(
        `Actions for ${name}`,
      );
      await frame();
    };
    return { user, input, in3D, picture, at, enter, menuOf };
  }

  const rows = () =>
    screen.getAllByRole('menuitem').map((row) => ({
      text: row.textContent,
      unavailable: row.getAttribute('aria-disabled') === 'true',
    }));
  const closeMenu = async () => {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await flush();
  };
  const choose = async (entry: string) => {
    fireEvent.click(
      screen.getByRole('menuitem', { name: new RegExp(`^${entry}`) }),
    );
    await frame();
    expect(screen.queryByRole('menu')).toBeNull();
  };
  const menuIn2D = async (name: string) => {
    fireEvent.contextMenu(node(name), { clientX: 100, clientY: 100 });
    await flush();
  };

  const counts = () =>
    document.querySelector('.sfg-status-counts')?.textContent;

  const FULL = [
    'Bakery',
    'Cooler',
    'Machine',
    'Mixer',
    'Oven',
    'Packer',
    'Room',
    'Spare part',
    'Thing',
    'scale',
    'slicer',
    'trolley',
  ];
  const all = (names: readonly string[]) => [...names].sort();
  const but = (...gone: string[]) =>
    all(FULL.filter((name) => !gone.includes(name)));

  it(
    'has the same entries, unavailable for the same reasons, for every node',
    { timeout: 20000 },
    async () => {
      const { enter, menuOf } = await app();
      const names = labels();
      expect(names).toEqual(all(FULL));
      const in2D = new Map<string, ReturnType<typeof rows>>();
      for (const name of names) {
        await menuIn2D(name);
        in2D.set(name, rows());
        await closeMenu();
      }
      await enter();

      for (const name of names) {
        await menuOf(name);
        expect(rows(), name).toEqual(in2D.get(name));
        await closeMenu();
        await frame();
      }

      // Guards the comparison: the five entries, and each reason occurs.
      const entries = in2D.get('Mixer')!.map(({ text }) => text);
      expect(entries).toHaveLength(5);
      ['Focus', 'Expand', 'Collapse', 'Hide', 'Remove'].forEach((entry, i) =>
        expect(entries[i]).toContain(entry),
      );
      const texts = [...in2D.values()].flat().map(({ text }) => text);
      for (const reason of [
        'No neighbours.',
        'All neighbours are shown.',
        'No neighbour to collapse.',
      ]) {
        expect(
          texts.some((text) => text!.includes(reason)),
          reason,
        ).toBe(true);
      }
    },
  );

  it.each([
    {
      entry: 'Focus',
      steps: [['Mixer', 'Focus']],
      shown: all(['Bakery', 'Cooler', 'Machine', 'Mixer', 'Oven']),
    },
    {
      entry: 'Expand',
      steps: [
        ['Mixer', 'Focus'],
        ['Bakery', 'Expand'],
      ],
      shown: all([
        'Bakery',
        'Cooler',
        'Machine',
        'Mixer',
        'Oven',
        'Room',
        'trolley',
      ]),
    },
    {
      entry: 'Collapse',
      steps: [['Bakery', 'Collapse']],
      shown: but('trolley', 'Room'),
    },
    { entry: 'Hide', steps: [['Oven', 'Hide']], shown: but('Oven') },
    { entry: 'Remove', steps: [['Cooler', 'Remove']], shown: but('Cooler') },
  ])(
    '$entry has the effect it has in 2D, and it stays after the return',
    async ({ steps, shown }) => {
      // The same in 2D first.
      await app();
      for (const [name, entry] of steps) {
        await menuIn2D(name!);
        await choose(entry!);
      }
      const expected = labels();
      const before = counts();
      // The view has really changed, so equal modes are no accident.
      expect(expected).not.toEqual(all(FULL));
      cleanup();
      vi.restoreAllMocks();

      const { enter, menuOf, in3D, picture, input } = await app();
      await enter();
      for (const [name, entry] of steps) {
        await menuOf(name!);
        await choose(entry!);
      }

      expect(pressed()).toBe(true);
      expect(expected).toEqual(shown);
      expect(in3D()).toEqual(expected);
      expect(picture().scenes.at(-1)!.bodies).toHaveLength(expected.length);
      expect(labels()).toEqual(expected);
      expect(counts()).toBe(before);
      const { view } = input();

      await to2D();

      expect(labels()).toEqual(expected);
      expect(counts()).toBe(before);
      await to3D();
      expect([...input().view.shownNodes]).toEqual([...view.shownNodes]);
    },
  );

  it('does nothing for an entry that is unavailable', async () => {
    const { enter, menuOf, input } = await app();
    await enter();
    const before = input().view;

    await menuOf('Spare part');
    fireEvent.click(screen.getByRole('menuitem', { name: /^Expand/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Collapse/ }));
    await frame();

    expect(input().view).toBe(before);
    expect(labels()).toEqual(all(FULL));
  });

  it('keeps the other functions of the view in 3D', async () => {
    const { user, enter, menuOf, in3D } = await app();
    await enter();

    // "Bring all back" after a removal, with the counts.
    await menuOf('Cooler');
    await choose('Remove');
    expect(counts()).toContain('1 removed');
    await user.click(screen.getByRole('button', { name: 'Bring all back' }));
    await frame();
    expect(in3D()).toEqual(all(FULL));

    // "Show full graph" after a focus.
    await menuOf('Mixer');
    await choose('Focus');
    await user.click(screen.getByRole('button', { name: 'Show full graph' }));
    await frame();
    expect(in3D()).toEqual(all(FULL));

    // The application's filter.
    await page.set({ isVisible: ({ shape }) => shape !== 'square' });
    expect(in3D()).not.toContain('Machine');
    expect(in3D()).toEqual(labels());
    expect(pressed()).toBe(true);
  });
});

describe('the actions that the application leaves to the user', () => {
  it('are those of 2D: a key for another one is left alone', async () => {
    const recorded = recordedGraph3D();
    await open(recorded.load3D, { menu: ['hide'], nodeMenu: false });
    act(() => page.graph.select('mixer'));
    await to3D();
    for (const name of ['f', 'e', 'c', 'Delete', 'ContextMenu']) {
      expect(fireEvent.keyDown(host()!, { key: name }), name).toBe(true);
    }
    const id = host()!.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)!.textContent).not.toMatch(
      /focuses|menu key/,
    );
    expect(fireEvent.keyDown(host()!, { key: 'h' })).toBe(false);
    await flush();
    expect(labels()).not.toContain('Mixer');
  });
});

describe('new data, settings and look in 3D', () => {
  const last = ({ scenes }: FakePicture) => scenes.at(-1)!;

  it('takes over data in place, with the viewpoint and the pins', async () => {
    const { nodes: before, links } = bakery();
    const recorded = recordedGraph3D();
    await open(recorded.load3D);
    await to3D();
    await frame();
    const picture = recorded.pictures[0]!;
    const { view, bodies } = last(picture);
    const element = host();

    // Another colour only: nothing moves.
    const nodes = before.map((node) =>
      node.id === 'mixer'
        ? { ...node, color: '#ff0000', label: 'Blender' }
        : node,
    );
    await page.set({ nodes });
    await frame();
    expect(last(picture).bodies[0]!.colour).toEqual([1, 0, 0]);
    expect(last(picture).bodies.map(({ at }) => at)).toEqual(
      bodies.map(({ at }) => at),
    );
    expect(host()!.textContent).toContain('Blender');
    expect(host()!.textContent).not.toContain('Mixer');

    await page.set({
      nodes: [
        ...nodes.filter(({ id }) => id !== 'spare'),
        { id: 'x' },
        { id: 'y' },
      ],
      links: [...links, { source: 'x', target: 'mixer' }],
    });
    await frame();
    expect(last(picture).bodies).toHaveLength(before.length + 1);
    expect(last(picture).view).toEqual(view);
    expect(picture.rooms.at(-1)).toEqual({
      bodies: before.length + 1,
      cones: links.length + 1,
    });
    expect(host()).toBe(element);
    expect(recorded.pictures).toHaveLength(1);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('follows the zoom range and the variables', async () => {
    const recorded = recordedGraph3D();
    await open(recorded.load3D);
    await to3D();
    await frame();
    const picture = recorded.pictures[0]!;
    const style = document.createElement('style');
    style.textContent =
      '.sfg-3d { --sfgi-background: #000; --sfgi-node: teal; --sfgi-dimmed: 0.5 }';
    document.head.append(style);

    await page.set({
      settings: { zoom: { min: 0.1, max: 0.25, maxFit: 0.2 } },
    });
    await frame();
    style.remove();

    expect(last(picture).view.k).toBe(0.25);
    expect(picture.tokens.at(-1)).toMatchObject({
      background: [0, 0, 0],
      dimmed: 0.5,
    });
    expect(last(picture).bodies[0]!.colour[1]).toBeCloseTo(128 / 255);
  });
});

describe('the pins of the two modes', () => {
  const at = { x: 10, y: 20, z: 30 };
  const inputOf = (stages: FakeStage[]) => stages.at(-1)!.inputs.at(-1)!;
  const send = async (
    stage: FakeStage,
    action: Parameters<FakeStage['callbacks']['dispatch']>[0],
  ) => {
    stage.callbacks.dispatch(action);
    await flush();
  };
  const isPinned = () => page.graph.node('oven')!.pinned;

  it('are released by "unpin" in the mode in view only', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    await pin('Oven');
    expect(isPinned()).toBe(true);

    await to3D();
    const stage = stages[0]!;
    // The pin of 2D is none in 3D.
    expect(isPinned()).toBe(false);
    expect(page.graph.state().anyPinned).toBe(false);
    await send(stage, { type: 'pinNode3D', node: 'oven', at });
    expect(isPinned()).toBe(true);
    page.graph.unpin('oven');
    await flush();
    expect(inputOf(stages).state.pins3D.size).toBe(0);
    expect(inputOf(stages).state.pins.size).toBe(1);

    await send(stage, { type: 'pinNode3D', node: 'oven', at });
    await to2D();
    page.graph.unpin('oven');
    await flush();
    expect(pinned()).toEqual([]);
    await to3D();
    expect(inputOf(stages).state.pins3D.get('oven')).toEqual(at);
  });

  it('keeps those of 3D through a hidden node, 2D and a lost drawing', async () => {
    const { load3D, stages } = fakeGraph3D();
    await open(load3D);
    await to3D();
    const stage = stages[0]!;
    await send(stage, { type: 'pinNode3D', node: 'oven', at });
    expect(isUnavailable(viewButton('Unpin all'))).toBe(false);

    await send(stage, { type: 'hideNode', node: 'oven' });
    await send(stage, { type: 'bringAllBack' });
    expect(inputOf(stages).state.pins3D.get('oven')).toEqual(at);

    await to2D();
    expect(isUnavailable(viewButton('Unpin all'))).toBe(true);
    expect(pinned()).toEqual([]);
    await to3D();
    stages.at(-1)!.callbacks.fail(new Error('lost'));
    await flush();
    await to3D();
    expect(stages).toHaveLength(3);
    expect(inputOf(stages).state.pins3D.get('oven')).toEqual(at);

    fireEvent.click(viewButton('Unpin all'));
    await flush();
    expect(inputOf(stages).state.pins3D.size).toBe(0);
  });
});
