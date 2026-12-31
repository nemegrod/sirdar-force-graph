/**
 * What the user does with a node of the 3D graph, by pointer and by keyboard,
 * and what says which node is which. The real stage with a picture that records
 * its scenes; no WebGL and no browser.
 */
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Stage3DController } from '../../src/3d/controller-3d.js';
import { Engine3D } from '../../src/3d/engine-3d.js';
import { dimColour } from '../../src/3d/lines.js';
import type { Rgb } from '../../src/3d/lines.js';
import { nearLimit, project, screenAxes } from '../../src/3d/viewpoint.js';
import type { Graph, NodeId } from '../../src/core/data/graph.js';
import { svgShape } from '../../src/core/index.js';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import { FOCUS_MARGIN } from '../../src/core/stage/camera.js';
import type { ForceGraphProps } from '../../src/react/index.js';
import {
  frame,
  offerWebGL2,
  pointOnBody,
  recordedGraph3D,
} from '../helpers/fake-stage-3d.js';
import { breakOff, land, lift, move as slide } from '../helpers/fingers.js';
import { bakery, handMesh, handParts, handShape } from '../helpers/graphs.js';
import type { GraphData } from '../helpers/graphs.js';
import { announced, node as node2D } from '../helpers/page.js';
import { nodes as nodes2D, nameOf as label, tooltip } from '../helpers/page.js';
import { menu, show } from '../helpers/react.js';
import {
  reportStageSize,
  setReducedMotion,
  STAGE_SIZE,
  LOADED,
} from '../helpers/setup.js';
import { viewButton } from '../helpers/view-card.js';

const host = () => document.querySelector<HTMLDivElement>('.sfg-3d')!;
const labels = () => nodes2D().map(label).sort();
const menuName = () => menu()?.getAttribute('aria-label') ?? null;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Where no node is. */
const EMPTY = { clientX: 3, clientY: 690 };

type Point = { clientX: number; clientY: number };

const LONG = 'A label that is far longer than twenty-four characters';
const MARKUP = '<b>bold</b>';
const COLOURS: Record<string, string> = { Machine: '#3e6fa3', Room: '#c9702e' };

/** The bakery in colours, with a long label, a label like markup and patterns. */
function many(): GraphData {
  const { nodes, links } = bakery();
  const more: GraphNode[] = [
    { id: 'long', label: LONG, pattern: 'dot' },
    { id: 'markup', label: MARKUP, pattern: 'hatch', shape: 'square' },
  ];
  const coloured = nodes.map((node) => ({
    ...node,
    color: COLOURS[node.group ?? ''],
  }));
  return { nodes: [...coloured, ...more], links };
}

/** The bakery with one dashed link whose name always shows. */
function declared(): GraphData {
  const { nodes, links } = bakery();
  const arrow: GraphLink = {
    source: 'Machine',
    target: 'Room',
    label: 'may stand in',
    line: 'dashed',
    arrow: 'open',
    color: '#404040',
    width: 1.5,
    labelAlways: true,
    labelItalic: true,
  };
  return { nodes, links: [...links, arrow] };
}

/** A colour from its form `#rrggbb`. */
const rgb = (hex: string): Rgb => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(
    (at) => parseInt(hex.slice(at, at + 2), 16) / 255,
  );
  return [r, g, b];
};
const BLACK = rgb('#000000');

async function enter(
  data: GraphData = bakery(),
  props: Partial<ForceGraphProps> = {},
) {
  offerWebGL2();
  const recorded = recordedGraph3D();
  const update = vi.spyOn(Stage3DController.prototype, 'update');
  const page = await show({ load3D: recorded.load3D, ...data, ...props });
  const to3D = async () => {
    fireEvent.click(viewButton('3D view'));
    await waitFor(() => expect(host()).not.toBeNull(), LOADED);
    await frame();
  };
  await to3D();

  const controller = () =>
    update.mock.contexts.at(-1) as unknown as {
      graph: Graph;
      engine: Engine3D;
      callbacks: {
        dispatch(action: unknown): void;
        onNodeMenu(node: NodeId, at: { x: number; y: number }): void;
        announce(message: string): void;
      };
    };
  const input = () => update.mock.calls.at(-1)![0];
  const picture = () => recorded.pictures.at(-1)!;
  const last = () => picture().scenes.at(-1)!;
  const nameOf = (id: NodeId | null) =>
    id === null ? null : controller().graph.nodes.get(id)!.label;
  const selected = () => nameOf(input().state.selection);
  const at = (name: string) => {
    const index = [...input().view.shownNodes].findIndex(
      (id) => nameOf(id) === name,
    );
    expect(index, name).toBeGreaterThanOrEqual(0);
    return pointOnBody(picture(), index);
  };
  /** As a search does with the node that is chosen. */
  const choose = async (name: string) => {
    const id = [...controller().graph.nodes.values()].find(
      (one) => one.label === name,
    )!.id;
    act(() => {
      page.graph.select(id);
      page.graph.highlight(id);
      page.graph.centre(id);
    });
    await frame();
  };
  return {
    page,
    controller,
    input,
    picture,
    last,
    nameOf,
    selected,
    at,
    to3D,
    choose,
  };
}

const down = (point: Point, init: PointerEventInit = {}) =>
  fireEvent.pointerDown(host(), {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    ...point,
    ...init,
  });
const up = (point: Point, init: PointerEventInit = {}) =>
  fireEvent.pointerUp(host(), {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: 0,
    ...point,
    ...init,
  });
const move = (point: Point, buttons = 0) =>
  fireEvent.pointerMove(host(), {
    pointerId: 1,
    pointerType: 'mouse',
    buttons,
    ...point,
  });

function click(point: Point, detail = 1, init: MouseEventInit = {}) {
  down(point, init);
  up(point, init);
  fireEvent.click(host(), { ...point, detail, ...init });
}

async function doubleClick(point: Point) {
  click(point, 1);
  click(point, 2);
  fireEvent.doubleClick(host(), { ...point, detail: 2 });
  await frame();
}

/** A right click; the browser sends `contextmenu` on press or on release. */
function rightClick(point: Point, on: 'press' | 'release' = 'press') {
  down(point, { button: 2, buttons: 2 });
  if (on === 'press') fireEvent.contextMenu(host(), { ...point, button: 2 });
  up(point, { button: 2 });
  if (on === 'release') fireEvent.contextMenu(host(), { ...point, button: 2 });
}

/** A movement with the button held, from a point. */
function drag(
  from: Point,
  dx: number,
  dy: number,
  init: PointerEventInit = {},
) {
  const to = { clientX: from.clientX + dx, clientY: from.clientY + dy };
  down(from, init);
  move(to, init.button === 1 ? 4 : 1);
  up(to, init);
  return to;
}

const overlayLabels = (group = '') => [
  ...host().querySelectorAll<SVGTextElement>(`${group} text.sfg-overlay-label`),
];
const overlayTexts = (group = '') =>
  overlayLabels(group)
    .map((one) => one.textContent!)
    .sort();
const overlayLabel = (name: string) =>
  overlayLabels().find((one) => one.textContent === name)!;
const rings = () =>
  [...host().querySelectorAll('circle.sfg-overlay-ring')].map((ring) => ({
    kind: ring.getAttribute('class')!.split(' ')[1],
    r: Number(ring.getAttribute('r')),
    transform: ring.getAttribute('transform'),
  }));
const texts2D = () =>
  nodes2D()
    .map((node) => node.querySelector('text.sfg-node-label')!.textContent!)
    .sort();

const consoleError = vi.fn<typeof console.error>();

beforeEach(() => {
  consoleError.mockReset();
  vi.spyOn(console, 'error').mockImplementation(consoleError);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  expect(consoleError).not.toHaveBeenCalled();
});

describe('the pointer', () => {
  it('selects with a click and clears with one on the background', async () => {
    const { selected, at } = await enter();

    for (const name of ['Mixer', 'Oven', 'Machine']) {
      click(at(name));
      await frame();
      expect(selected()).toBe(name);
    }
    click(EMPTY);
    await frame();
    expect(selected()).toBeNull();
  });

  it('expands with a double click on a node, not on the background', async () => {
    const { controller, input, at } = await enter();
    const all = labels();
    act(() =>
      controller().callbacks.dispatch({
        type: 'hideNode',
        node: [...controller().graph.nodes.values()].find(
          (n) => n.label === 'trolley',
        )!.id,
      }),
    );
    await frame();

    await doubleClick(EMPTY);
    expect(labels()).not.toContain('trolley');

    await doubleClick(at('Bakery'));
    expect(labels()).toEqual(all);
    expect(input().view.shownNodes.size).toBe(all.length);
  });

  it.each(['press', 'release'] as const)(
    'opens the menu at the pointer with contextmenu on %s',
    async (on) => {
      const { at, input, controller } = await enter();
      const before = input().state.selection;
      const point = at('Mixer');
      const opened = vi.spyOn(controller().callbacks, 'onNodeMenu');

      rightClick(point, on);
      await frame();

      expect(menuName()).toBe('Actions for Mixer');
      expect(opened).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
        x: point.clientX,
        y: point.clientY,
      });
      expect(input().state.selection).toBe(before);

      // A right click on another node moves the menu to it.
      rightClick(at('Oven'), on);
      await frame();
      expect(menuName()).toBe('Actions for Oven');

      // Elsewhere it only closes.
      rightClick(EMPTY, on);
      await frame();
      expect(menu()).toBeNull();
      expect(input().state.selection).toBe(before);

      rightClick(EMPTY, on);
      expect(menu()).toBeNull();
    },
  );

  it('does nothing else with a press that closes a menu', async () => {
    const { at, selected, input } = await enter();
    click(at('Oven'));
    await frame();

    for (const point of [at('Cooler'), EMPTY]) {
      rightClick(at('Mixer'));
      await frame();
      click(point);
      await frame();
      expect(menu()).toBeNull();
      expect(selected()).toBe('Oven');
    }

    // Nor does a double click whose first press closed it.
    const bakery = at('Bakery');
    rightClick(at('Mixer'));
    await frame();
    const view = input().view;
    await doubleClick(bakery);
    expect(selected()).toBe('Oven');
    expect(input().view).toBe(view);
  });

  it('takes a turn or a pan for no click, double click or menu', async () => {
    const { at, selected, input, last } = await enter();
    click(at('Oven'));
    await frame();

    for (const [from, init] of [
      [() => EMPTY, {}],
      [() => at('Mixer'), { shiftKey: true }],
    ] as const) {
      const before = last().view;
      const places = last().bodies.map((body) => body.at.toArray());
      const end = drag(from(), 60, -20, init);
      fireEvent.click(host(), { ...end, detail: 1 });
      await frame();
      expect(last().view).not.toEqual(before);
      expect(last().bodies.map((body) => body.at.toArray())).toEqual(places);
      expect(selected()).toBe('Oven');
    }
    expect(input().state.pins.size).toBe(0);

    // A pan from a node that ends where it began, then a click: no double
    // click. A node moved back to where it began has its own case below.
    const mixer = at('Mixer');
    const view = input().view;
    down(mixer, { shiftKey: true });
    move({ ...mixer, clientX: mixer.clientX + 40 }, 1);
    move(mixer, 1);
    up(mixer);
    fireEvent.click(host(), { ...mixer, detail: 1 });
    click(mixer, 2);
    fireEvent.doubleClick(host(), { ...mixer, detail: 2 });
    await frame();
    expect(input().view).toBe(view);

    // No menu while a turn is under way.
    const oven = at('Oven');
    down(oven);
    move({ ...oven, clientX: oven.clientX + 40 }, 1);
    fireEvent.contextMenu(host(), oven);
    up(oven);
    expect(menu()).toBeNull();
  });

  it('shows the cursor and the tooltip of a node, without "Pinned"', async () => {
    const { at, to3D } = await enter();
    // Back to 2D to pin the mixer by a drag, then to 3D again.
    fireEvent.click(viewButton('3D view'));
    const drag2D = (type: string, target: Element, x: number) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        buttons: type === 'mouseup' ? 0 : 1,
        clientX: x,
        clientY: 100,
      });
      Object.defineProperty(event, 'view', { value: window });
      fireEvent(target, event);
    };
    drag2D('mousedown', node2D('Mixer'), 100);
    drag2D('mousemove', document.body, 160);
    drag2D('mouseup', document.body, 160);
    await frame();
    expect(node2D('Mixer').classList).toContain('is-pinned');
    // What the node shows in 2D, to compare with.
    fireEvent.pointerEnter(node2D('Mixer'), { pointerType: 'mouse' });
    fireEvent.mouseEnter(node2D('Mixer'));
    await waitFor(() => expect(tooltip()).not.toBeNull());
    const in2D = tooltip()!.textContent;
    expect(in2D).toContain('Pinned');
    fireEvent.mouseLeave(node2D('Mixer'));
    fireEvent.pointerLeave(node2D('Mixer'), { pointerType: 'mouse' });
    await waitFor(() => expect(tooltip()).toBeNull());
    await to3D();

    move(at('Mixer'));
    await frame();
    expect(host().classList).toContain('is-over-node');
    await waitFor(() => expect(tooltip()).not.toBeNull());
    expect(tooltip()!.textContent).toBe(in2D!.replace('Pinned', ''));

    move(EMPTY);
    await frame();
    expect(host().classList).not.toContain('is-over-node');
    await waitFor(() => expect(tooltip()).toBeNull());

    for (const [start, init, cursor] of [
      [() => EMPTY, {}, 'is-turning'],
      [() => at('Mixer'), {}, 'is-dragging'],
      [() => at('Mixer'), { shiftKey: true }, 'is-panning'],
    ] as const) {
      const from = start();
      down(from, init);
      move({ ...from, clientX: from.clientX + 30 }, 1);
      await frame();
      await act(() => pause(600));
      expect(host().classList).toContain(cursor);
      expect(host().classList).not.toContain('is-over-node');
      expect(tooltip()).toBeNull();
      up(from);
      expect(host().classList).not.toContain(cursor);
      await frame();
    }

    rightClick(at('Mixer'));
    move(at('Oven'));
    await frame();
    await act(() => pause(600));
    expect(menu()).not.toBeNull();
    expect(tooltip()).toBeNull();
  });

  it('leaves out a node beyond the near limit, which is then not hit', async () => {
    const { controller, input, last, nameOf, selected } = await enter();
    // A quarter turn puts the width of the graph in depth; then zoom in full.
    drag(EMPTY, 225, 0);
    fireEvent.wheel(host(), { deltaY: -100_000, clientX: 500, clientY: 350 });
    await frame();
    const { view, frame: at, bodies } = last();
    const beyond = [...input().view.shownNodes].filter((id) => {
      const { x, y, z, body } = controller().engine.node(id);
      const here = last().bodies.find(
        (b) => b.at.x === x && b.at.y === y && b.at.z === z,
      );
      const near =
        project(new Vector3(x, y, z), view, at).depth - body < nearLimit(at);
      expect(here === undefined, nameOf(id)!).toBe(near);
      return near;
    });
    expect(beyond.length).toBeGreaterThan(0);
    expect(bodies).toHaveLength(input().view.shownNodes.size - beyond.length);

    expect(overlayLabels()).toHaveLength(bodies.length);
    for (const id of beyond) {
      expect(overlayTexts()).not.toContain(nameOf(id));
    }
    act(() =>
      controller().callbacks.dispatch({ type: 'selectNode', node: beyond[0] }),
    );
    await frame();
    expect(rings()).toEqual([]);
    act(() => controller().callbacks.dispatch({ type: 'clearSelection' }));
    await frame();

    for (const id of beyond) {
      const { x, y, z } = controller().engine.node(id);
      const centre = project(new Vector3(x, y, z), view, at);
      if (centre.depth <= 0) continue;
      click({ clientX: centre.x, clientY: centre.y });
      expect(selected()).not.toBe(nameOf(id));
    }
  });
});

describe('the keys', () => {
  const key = (name: string, init: KeyboardEventInit = {}) =>
    fireEvent.keyDown(host(), { key: name, ...init });
  const press = async (name: string, init: KeyboardEventInit = {}) => {
    const passed = key(name, init);
    await frame();
    return passed;
  };

  it('turns, pans, zooms and fits, and moves from no node to another', async () => {
    const { at, selected, last } = await enter();
    click(at('Mixer'));
    act(() => host().focus());
    await frame();
    const start = last().view;

    for (const name of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      const before = last().view;
      expect(await press(name)).toBe(false);
      expect(last().view.turn.angleTo(before.turn)).toBeCloseTo(Math.PI / 12);
      expect(last().view.centre).toEqual(before.centre);

      const turned = last().view;
      await press(name, { shiftKey: true });
      expect(last().view.turn).toBe(turned.turn);
      expect(last().view.centre.distanceTo(turned.centre)).toBeCloseTo(
        80 / turned.k,
      );
    }
    expect(selected()).toBe('Mixer');
    expect(document.activeElement).toBe(host());

    const { k } = last().view;
    await press('+');
    expect(last().view.k).toBeCloseTo(k * 1.25);
    await press('-');
    expect(last().view.k).toBeCloseTo(k);
    await press('0');
    expect(last().view.centre.distanceTo(start.centre)).toBeLessThan(400);
  });

  it.each([
    ['f', 'focus'],
    ['e', 'expand'],
    ['c', 'collapse'],
    ['h', 'hide'],
    ['Delete', 'remove'],
    ['Backspace', 'remove'],
  ])('%s acts on the selected node as in 2D', async (name, what) => {
    const { at, input, controller } = await enter();
    const all = labels();
    const bakery = [...controller().graph.nodes.values()].find(
      (n) => n.label === 'Bakery',
    )!.id;
    if (what === 'expand') {
      act(() =>
        controller().callbacks.dispatch({
          type: 'collapseNode',
          node: bakery,
        }),
      );
      await frame();
    }
    click(at('Bakery'));
    await frame();

    await press(name);

    const gone = all.filter((one) => !labels().includes(one));
    if (what === 'focus') {
      expect(input().state.focus).not.toBeNull();
      expect(labels()).toContain('trolley');
      expect(gone.length).toBeGreaterThan(0);
    } else if (what === 'expand') {
      expect(gone).toEqual([]);
    } else if (what === 'collapse') {
      expect(gone).toContain('trolley');
      expect(labels()).toContain('Bakery');
    } else {
      expect(gone).toContain('Bakery');
      expect(input().state[what === 'hide' ? 'hidden' : 'removed']).toContain(
        bakery,
      );
    }
    expect(input().view.shownNodes.size).toBe(labels().length);
  });

  it('does not repeat what takes nodes away while a key is held', async () => {
    const { at, input, last } = await enter();
    click(at('Bakery'));
    await frame();
    const view = input().view;

    for (const name of ['c', 'h', 'Delete', 'Backspace']) {
      expect(await press(name, { repeat: true })).toBe(false);
    }
    expect(input().view).toBe(view);
    const { k } = last().view;
    await press('+', { repeat: true });
    expect(last().view.k).toBeCloseTo(k * 1.25);
  });

  it('says why a command on a node, M and R included, does nothing', async () => {
    const { at, input, controller, page } = await enter();
    const said = vi.spyOn(controller().callbacks, 'announce');
    const commands = ['f', 'e', 'c', 'h', 'Delete', 'ContextMenu'];
    for (const name of [...commands, 'm', 'M', 'r', 'R']) {
      const { state } = input();
      said.mockClear();
      await press(name);
      expect(said, name).toHaveBeenCalledExactlyOnceWith(
        'No node is selected. Search for one first.',
      );
      expect(input().state).toBe(state);
      expect(menu()).toBeNull();
    }
    // Enter is not the graph's without a picked-up node.
    said.mockClear();
    expect(await press('Enter')).toBe(true);
    expect(said).not.toHaveBeenCalled();

    click(at('Oven'));
    await frame();
    const oven = input().state.selection!;
    // Nor with a selected node; R on a node without a pin changes nothing.
    for (const name of ['Enter', 'r', 'R']) {
      const { state } = input();
      said.mockClear();
      expect(await press(name)).toBe(name === 'Enter');
      expect(input().state).toBe(state);
      expect(said).not.toHaveBeenCalled();
    }

    // The application's filter takes the selected node out of the view.
    await page.set({ isVisible: ({ id }) => id !== 'oven' });
    await frame();
    expect(input().view.shownNodes.has(oven)).toBe(false);
    expect(input().state.selection).toBe(oven);
    for (const name of ['h', 'm', 'r']) {
      const { state } = input();
      said.mockClear();
      await press(name);
      expect(said, name).toHaveBeenCalledExactlyOnceWith('Oven is not shown.');
      expect(input().state).toBe(state);
    }
  });

  it('Escape clears the highlight, else the focus, else the selection', async () => {
    const { choose, input, selected } = await enter();
    await choose('Mixer');
    act(() => host().focus());
    await press('f');
    expect(input().state.highlight).not.toBeNull();
    expect(input().state.focus).not.toBeNull();

    await press('Escape');
    expect(input().state.highlight).toBeNull();
    expect(input().state.focus).not.toBeNull();
    await press('Escape');
    expect(input().state.focus).toBeNull();
    expect(selected()).toBe('Mixer');
    await press('Escape');
    expect(selected()).toBeNull();
  });

  it.each([
    ['the menu key', 'ContextMenu', {}],
    ['Shift+F10', 'F10', { shiftKey: true }],
  ])('%s opens the menu of the selected node', async (_, name, init) => {
    const { at } = await enter();
    click(at('Oven'));
    await frame();
    act(() => host().focus());

    await press(name, init);

    expect(menuName()).toBe('Actions for Oven');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await frame();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(host());
  });

  it('is one named tab stop with its description and nothing inside', async () => {
    await enter();

    expect(host().getAttribute('role')).toBe('application');
    expect(host().getAttribute('tabindex')).toBe('0');
    expect(host().getAttribute('aria-label')).toBe('Graph, 3D');
    expect(
      document.getElementById(host().getAttribute('aria-describedby')!)!
        .textContent,
    ).toBe(
      'A picture of the view in three dimensions. Its nodes are not read out ' +
        'one by one; the 2D graph gives the same view node by node. Arrow ' +
        'keys turn the graph, Shift with an arrow key pans, plus and minus ' +
        'zoom, 0 fits. For the selected node, chosen through search or ' +
        'with a click, the menu key or Shift+F10 opens its menu, F focuses ' +
        'on it, E adds its neighbours, C hides the neighbours that link to ' +
        'nothing else, H hides it, Delete or Backspace removes it, M picks ' +
        'it up, then the arrow keys move it, Enter drops and pins it and ' +
        'Escape puts it back, R unpins it. Escape clears the highlight, ' +
        'else shows the full graph, else clears the selection.',
    );
    expect(
      [...host().children].map((child) => [
        child.tagName,
        child.getAttribute('aria-hidden'),
      ]),
    ).toEqual([
      ['CANVAS', 'true'],
      ['svg', 'true'],
    ]);
  });
});

/** Where the picture has a node, and the radius of its outline, in px. */
function drawn(
  { input, last, nameOf }: Awaited<ReturnType<typeof enter>>,
  name: string,
) {
  const index = [...input().view.shownNodes].findIndex(
    (id) => nameOf(id) === name,
  );
  const { bodies, view, frame: at } = last();
  const { at: place, radius, square } = bodies[index]!;
  const { x, y, scale } = project(place, view, at);
  return { x, y, outline: (square ? Math.sqrt(3) : 1) * radius * scale };
}

describe('labels, marks, rings and dimming', () => {
  it('labels every shown node under its outline, cut as in 2D', async () => {
    const stage = await enter(many());
    const { controller, input, last } = stage;

    expect(overlayLabels()).toHaveLength(input().view.shownNodes.size);
    expect(overlayTexts()).toEqual(texts2D());
    expect(overlayTexts()).toContain(`${LONG.slice(0, 24)}…`);
    const placed = () => {
      for (const name of ['Mixer', 'Bakery', 'Machine']) {
        const { x, y, outline } = drawn(stage, name);
        expect(overlayLabel(name).getAttribute('transform')).toBe(
          `translate(${x},${y + outline + 3})`,
        );
      }
    };
    placed();
    // Set as text, and the farther come first, so that the nearer lie over them.
    expect(overlayTexts()).toContain(MARKUP);
    expect(host().querySelector('b')).toBeNull();
    const { view, frame: at, bodies } = last();
    const depths = overlayLabels('.sfg-overlay-labels').map((one) => {
      const [x, y] = one.getAttribute('transform')!.match(/-?[\d.]+/g)!;
      const body = bodies.find(({ at: place, radius, square }) => {
        const p = project(place, view, at);
        const outline = (square ? Math.sqrt(3) : 1) * radius * p.scale;
        return p.x === Number(x) && p.y + outline + 3 === Number(y);
      })!;
      return project(body.at, view, at).depth;
    });
    expect(depths).toEqual([...depths].sort((a, b) => b - a));

    // The sizes are those of 2D, as lengths in space.
    const sizes = [...input().view.shownNodes].map((id) => {
      const shape = nodes2D()
        .find((node) => node.getAttribute('data-node') === id)!
        .querySelector('.sfg-node-shape')!;
      return Number(
        shape.getAttribute('r') ?? Number(shape.getAttribute('width')) / 2,
      );
    });
    expect(last().bodies.map(({ radius }) => radius)).toEqual(sizes);

    // They follow a turn: the same elements, moved.
    const mixer = overlayLabel('Mixer');
    const before = mixer.getAttribute('transform');
    drag(EMPTY, 90, 30);
    await frame();
    expect(overlayLabel('Mixer')).toBe(mixer);
    expect(mixer.getAttribute('transform')).not.toBe(before);
    placed();

    // The marks handed to the picture are those of 2D.
    const patterns = [...input().view.shownNodes].map(
      (id) => controller().graph.nodes.get(id)!.pattern,
    );
    const marks = last().bodies.map((body) => body.mark ?? 'none');
    expect(marks).toEqual(patterns);
    expect(last().bodies.map(({ colour }) => colour)).toContainEqual(
      rgb('#3e6fa3'),
    );
    expect(marks).toContain('hatch');
    expect(marks).toContain('dot');
  });

  it('drops the label of a hidden node, and all but the marked with the switch off', async () => {
    const stage = await enter();
    const { controller, input, at } = stage;
    const all = overlayTexts();

    click(at('Bakery'));
    await frame();
    fireEvent.keyDown(host(), { key: 'h' });
    await frame();
    // Gone with their nodes: the bakery and what it takes along.
    expect(overlayTexts()).toEqual(texts2D());
    expect(overlayTexts()).not.toContain('Bakery');
    expect(overlayTexts().length).toBeLessThan(all.length);
    expect(rings()).toEqual([]);

    click(at('Mixer'));
    await frame();
    act(() =>
      controller().callbacks.dispatch({ type: 'setNodeLabels', on: false }),
    );
    await frame();
    expect(overlayTexts()).toEqual(['Mixer']);

    // The node under the pointer has one too, over the others, and no ring.
    move(at('Oven'));
    await frame();
    expect(overlayTexts('.sfg-overlay-marked')).toEqual(['Mixer', 'Oven']);
    expect(rings().map(({ kind }) => kind)).toEqual(['is-selected']);
    fireEvent.pointerLeave(host());
    expect(overlayTexts()).toEqual(['Mixer']);

    // And the node the view is focused on.
    fireEvent.keyDown(host(), { key: 'f' });
    await frame();
    click(at('Oven'));
    await frame();
    expect(input().state.focus).not.toBeNull();
    expect(overlayTexts()).toEqual(['Mixer', 'Oven']);
  });

  it('rings the selected and the highlighted node and fades the others', async () => {
    const stage = await enter();
    const { choose, controller, input, last, nameOf, selected, at } = stage;
    const plain = last();

    await choose('Mixer');

    const highlight = input().state.highlight!;
    expect(nameOf(highlight)).toBe('Mixer');
    const mixer = drawn(stage, 'Mixer');
    const here = `translate(${mixer.x},${mixer.y})`;
    expect(rings()).toEqual([
      { kind: 'is-selected', r: mixer.outline + 4, transform: here },
      { kind: 'is-highlighted', r: mixer.outline + 8, transform: here },
    ]);
    const shown = [...input().view.shownNodes];
    shown.forEach((id, i) => {
      const body = last().bodies[i]!;
      const { color } = controller().graph.nodes.get(id)!;
      const full = color === null ? BLACK : rgb(color);
      const other = id !== highlight;
      expect(body.dimmed).toBe(other);
      expect(body.colour).toEqual(other ? dimColour(full, BLACK, 0.35) : full);
      expect(overlayLabel(nameOf(id)!).classList.contains('is-dimmed')).toBe(
        other,
      );
    });
    expect(last().strips.map(({ colour }) => colour)).toEqual(
      plain.strips.map(({ colour }) => dimColour(colour, BLACK, 0.35)),
    );
    expect(overlayLabel('Mixer').classList).toContain('is-highlighted');
    expect(overlayTexts('.sfg-overlay-marked')).toEqual(['Mixer']);

    // The selection moves on; its ring goes along, the highlight stays.
    click(at('Oven'));
    await frame();
    expect(selected()).toBe('Oven');
    expect(rings().map(({ kind, r }) => [kind, r])).toEqual([
      ['is-selected', drawn(stage, 'Oven').outline + 4],
      ['is-highlighted', drawn(stage, 'Mixer').outline + 8],
    ]);

    // Round a cube it goes round the sphere that holds it.
    click(at('Machine'));
    await frame();
    expect(rings()[0]!.r).toBe(drawn(stage, 'Machine').outline + 4);

    act(() => controller().callbacks.dispatch({ type: 'stageEscape' }));
    await frame();
    expect(input().state.highlight).toBeNull();
    expect(last().bodies.some((body) => body.dimmed)).toBe(false);
    expect(host().querySelector('.sfg-overlay-label.is-dimmed')).toBeNull();
    expect(rings().map(({ kind }) => kind)).toEqual(['is-selected']);
  });
});

describe('the corrections of presses, menu and newcomers', () => {
  it.each([
    ['primary', 0, 1],
    ['middle', 1, 4],
    ['secondary', 2, 2],
  ])(
    'only closes an open menu with a press of the %s button',
    async (_, button, buttons) => {
      const { at, input, last, selected } = await enter();

      for (const point of [at('Oven'), EMPTY]) {
        rightClick(at('Mixer'));
        await frame();
        expect(menu()).not.toBeNull();
        const { view } = last();
        const shown = input().view;
        const to = { ...point, clientX: point.clientX + 60 };

        down(point, { button, buttons });
        move(to, buttons);
        up(to, { button });
        await frame();

        expect(menu()).toBeNull();
        expect(last().view).toEqual(view);
        expect(input().view).toBe(shown);
        expect(selected()).toBeNull();
        expect(host().classList).not.toContain('is-turning');
        expect(host().classList).not.toContain('is-panning');
      }
    },
  );

  it('takes Ctrl with the primary button for a press like any other', async () => {
    const { at, selected, input, last } = await enter();
    const ctrl = { ctrlKey: true };

    // Moved from the background: it turns, and ends in no click.
    let view = last().view;
    const end = drag(EMPTY, 60, -20, ctrl);
    fireEvent.click(host(), { ...end, ...ctrl, detail: 1 });
    await frame();
    expect(last().view.turn.angleTo(view.turn)).toBeGreaterThan(0);
    expect(selected()).toBeNull();

    // Moved from a node: it moves the node and pins it, and nothing turns.
    view = last().view;
    const moved = drag(at('Mixer'), 60, 20, ctrl);
    fireEvent.click(host(), { ...moved, ...ctrl, detail: 1 });
    await frame();
    expect(last().view).toBe(view);
    expect(input().state.pins3D.size).toBe(1);
    expect(selected()).toBeNull();
    const pins = input().state.pins3D;

    // With Shift it pans.
    view = last().view;
    drag(at('Mixer'), 60, 20, { ...ctrl, shiftKey: true });
    await frame();
    expect(last().view.turn).toBe(view.turn);
    expect(last().view.centre.distanceTo(view.centre)).toBeGreaterThan(0);

    // Not moved: a click.
    const oven = at('Oven');
    down(oven, ctrl);
    up(oven, ctrl);
    fireEvent.click(host(), { ...oven, ...ctrl, detail: 1 });
    await frame();
    expect(selected()).toBe('Oven');

    // A `contextmenu` at the press, as on macOS, ends it.
    const mixer = at('Mixer');
    view = last().view;
    down(mixer, ctrl);
    fireEvent.contextMenu(host(), { ...mixer, ...ctrl });
    const to = { ...mixer, clientX: mixer.clientX + 60 };
    move(to, 1);
    up(to);
    fireEvent.click(host(), { ...to, detail: 1 });
    await frame();
    expect(last().view).toEqual(view);
    expect(input().state.pins3D).toBe(pins);
    expect(selected()).toBe('Oven');
    expect(menuName()).toBe('Actions for Mixer');
  });

  it('opens nothing for a `contextmenu` from the keyboard', async () => {
    const { at, controller } = await enter();
    click(at('Oven'));
    await frame();
    const opened = vi.spyOn(controller().callbacks, 'onNodeMenu');
    const mixer = at('Mixer');

    fireEvent.keyDown(host(), { key: 'F13' });
    expect(fireEvent.contextMenu(host(), mixer)).toBe(false);
    await frame();
    expect(opened).not.toHaveBeenCalled();
    expect(menu()).toBeNull();

    // A key held from before a right-click sends repeats only.
    down(mixer, { button: 2, buttons: 2 });
    fireEvent.keyDown(host(), { key: 'Shift', repeat: true });
    fireEvent.contextMenu(host(), { ...mixer, button: 2 });
    await frame();
    expect(menuName()).toBe('Actions for Mixer');
  });

  it('puts a returning member beside the node expanded now', async () => {
    const { at, controller, input, nameOf } = await enter();
    const press = async (name: string, key: string) => {
      click(at(name));
      await frame();
      fireEvent.keyDown(host(), { key });
      await frame();
    };
    await press('Mixer', 'f');
    const oven = [...input().view.shownNodes].find(
      (id) => nameOf(id) === 'Oven',
    )!;
    await press('Oven', 'h');
    expect(input().view.shownNodes.has(oven)).toBe(false);

    const cooler = [...input().view.shownNodes].find(
      (id) => nameOf(id) === 'Cooler',
    )!;
    const { engine } = controller();
    const arrange = Engine3D.prototype.arrange;
    let apart: Record<string, number> = {};
    vi.spyOn(Engine3D.prototype, 'arrange').mockImplementation(function (
      this: Engine3D,
      scene,
    ) {
      arrange.call(this, scene);
      // Where the newcomer starts, before the layout settles.
      const from = engine.node(oven);
      apart = Object.fromEntries(
        [...scene.nodes]
          .filter((id) => id !== oven)
          .map((id) => {
            const { x, y, z } = engine.node(id);
            return [
              nameOf(id)!,
              Math.hypot(x - from.x, y - from.y, z - from.z),
            ];
          }),
      );
    });

    await press('Cooler', 'e');

    expect(input().view.shownNodes.has(oven)).toBe(true);
    const first = input().state.focus!.broughtInBy.get(oven)!;
    expect(nameOf(first)).toBe('Mixer');
    // At the distance the link force aims at, from the cooler.
    const { linkDistance } = input().state;
    expect(input().state.selection).toBe(cooler);
    expect(apart.Cooler).toBeCloseTo(linkDistance);
    expect(apart.Mixer).not.toBeCloseTo(linkDistance);
  });
});

describe('links, arrows and their names', () => {
  const names = (group = '') => [
    ...host().querySelectorAll<SVGTextElement>(`text.sfg-overlay-name${group}`),
  ];
  const arrowNames = () => names('.is-italic').map((n) => n.textContent);

  /** The token colours, which no stylesheet gives in jsdom. */
  let style: HTMLStyleElement;
  beforeEach(() => {
    style = document.createElement('style');
    style.textContent =
      '.sfg-3d { --sfgi-background: #ffffff; --sfgi-ring: #000000;' +
      ' --sfgi-link: #808080; --sfgi-dimmed: 50%; }';
    document.head.append(style);
  });
  afterEach(() => style.remove());

  /** The point at the middle of a name, in the window. */
  const onName = (element: Element) => {
    const [clientX, clientY] = element
      .getAttribute('transform')!
      .match(/-?[\d.]+/g)!
      .map(Number);
    return { clientX: clientX!, clientY: clientY! };
  };

  it('names every arrow, and the others with "Link labels" on', async () => {
    const stage = await enter(declared());
    const { controller, input, last, page } = stage;
    const dashed = () => last().strips.filter(({ dash }) => dash !== null);

    expect(arrowNames()).toEqual(['may stand in']);
    expect(names()).toHaveLength(1);
    expect(dashed().map(({ width, dash }) => [width, dash])).toEqual([
      [1.5, [6, 4]],
    ]);

    expect(dashed()[0]!.colour).toEqual(rgb('#404040'));
    expect(last().cones[0]!.colour).toEqual(rgb('#808080'));
    // The names lie under the node labels.
    const layers = [...host().querySelector('svg')!.children].map((layer) =>
      layer.getAttribute('class'),
    );
    expect(layers.indexOf('sfg-overlay-names')).toBeLessThan(
      layers.indexOf('sfg-overlay-labels'),
    );

    act(() =>
      controller().callbacks.dispatch({ type: 'setLinkLabels', on: true }),
    );
    await frame();
    expect(names()).toHaveLength(input().view.shownLinks.length);
    expect(arrowNames()).toEqual(['may stand in']);
    expect(names().map((n) => n.textContent)).toContain('feeds');

    // The application's filter takes the arrow and its name.
    await page.set({ isLinkVisible: ({ line }) => line !== 'dashed' });
    await frame();
    expect(arrowNames()).toEqual([]);
    expect(dashed()).toEqual([]);
    expect(names()).toHaveLength(input().view.shownLinks.length);
    expect(last().cones).toHaveLength(input().view.shownLinks.length);
  });

  it('are fitted with the height of the text that is set', async () => {
    // One large node, so that its label below it is what limits the fit.
    const one = { nodes: [{ id: 'a', size: 60 }], links: [] };
    const { page, last, controller } = await enter(one, {
      settings: { zoom: { max: 20, maxFit: 20 } },
    });
    await waitFor(
      () => expect(controller().engine.running).toBe(false),
      LOADED,
    );
    const fitted = async (size: number) => {
      act(() => page.graph.setTextSize(size));
      await frame();
      act(() => page.graph.fit());
      await frame();
      return last().view.k;
    };
    const small = await fitted(12);
    expect(await fitted(36)).toBeLessThan(small);
  });

  it('have the size of text that is set, and nothing moves for it', async () => {
    const { page, last, controller, picture } = await enter(declared());
    const seen = () => {
      const { view, bodies } = last();
      return [view, bodies.map(({ at }) => ({ ...at }))];
    };
    await waitFor(
      () => expect(controller().engine.running).toBe(false),
      LOADED,
    );
    await frame();
    const before = JSON.stringify(seen());
    const pictures = picture().scenes.length;
    const heat = vi.spyOn(Engine3D.prototype, 'heat');
    expect(host().style.fontSize).toBe('');

    act(() => page.graph.setTextSize(36));
    await frame();
    expect(host().style.fontSize).toBe('36px');
    expect(picture().scenes.length).toBeGreaterThan(pictures);
    expect(JSON.stringify(seen())).toBe(before);
    expect(heat).not.toHaveBeenCalled();
    // The name is found at its height, in px below its middle.
    const name = onName(names('.is-italic')[0]!);
    move({ ...name, clientY: name.clientY + 20 });
    await frame();
    await waitFor(() => expect(tooltip()?.textContent).toBe('may stand in'));

    act(() => page.graph.resetLayout());
    await frame();
    expect(host().style.fontSize).toBe('');
  });

  it('tells about a link, an arrow and its name; a node wins', async () => {
    const stage = await enter(declared());
    const { at, last } = stage;
    const hover = async (point: Point) => {
      move(EMPTY);
      await frame();
      await waitFor(() => expect(tooltip()).toBeNull());
      move(point);
      await frame();
      await waitFor(() => expect(tooltip()).not.toBeNull());
      return tooltip()!.textContent!;
    };

    const onArrowName = await hover(onName(names('.is-italic')[0]!));
    expect(onArrowName).toBe('may stand in');

    // Three quarters along the dashed line, away from its name.
    const arrow = last().strips.find(({ dash }) => dash !== null)!;
    const [a, b] = [arrow.points[0]!, arrow.points.at(-1)!];
    const onLine = await hover({
      clientX: a.x + (b.x - a.x) * 0.75,
      clientY: a.y + (b.y - a.y) * 0.75,
    });
    expect(onLine).toBe(onArrowName);

    // Some solid straight link is free of nodes and arrows somewhere.
    const straight = last().strips.filter(
      ({ dash, points, width }) =>
        dash === null && width === 1 && points.length === 2,
    );
    move(EMPTY);
    await frame();
    let stated = '';
    for (const { points } of straight) {
      const [from, to] = [points[0]!, points[1]!];
      move({
        clientX: (from.x + to.x) / 2,
        clientY: (from.y + to.y) / 2,
      });
      await frame();
      if (host().classList.contains('is-over-node')) continue;
      await waitFor(() => expect(tooltip()).not.toBeNull());
      stated = tooltip()!.textContent!;
      break;
    }
    // The tooltip of such a link is its name alone.
    expect(['feeds', 'stands in', 'see also', 'is a']).toContain(stated);
    expect(stated).not.toBe(onArrowName);

    // The lines start at the middle of a node, which is what is found there.
    expect(await hover(at('Mixer'))).toContain('Mixer');
    expect(host().classList).toContain('is-over-node');
  });

  it('fades lines, heads and names while a node is highlighted', async () => {
    const { choose, input, last } = await enter(declared());
    const plain = last();
    const surface = rgb('#ffffff');
    expect(plain.cones[0]!.colour).toEqual(rgb('#808080'));

    await choose('Mixer');

    expect(input().state.highlight).not.toBeNull();
    expect(last().cones.map(({ colour }) => colour)).toEqual(
      plain.cones.map(({ colour }) => dimColour(colour, surface, 0.5)),
    );
    // Lines and the strokes of the open head alike.
    expect(last().strips.map(({ colour }) => colour)).toEqual(
      plain.strips.map(({ colour }) => dimColour(colour, surface, 0.5)),
    );
    expect(names()).not.toHaveLength(0);
    expect(names('.is-dimmed')).toHaveLength(names().length);
  });
});

describe('a node moved with the pointer', () => {
  type Stage = Awaited<ReturnType<typeof enter>>;
  const idOf = ({ controller }: Stage, name: string) =>
    [...controller().graph.nodes.values()].find((n) => n.label === name)!.id;
  const placeOf = (stage: Stage, name: string) => {
    const { x, y, z } = stage.controller().engine.node(idOf(stage, name));
    return new Vector3(x, y, z);
  };
  const drawn = (stage: Stage, name: string) =>
    project(placeOf(stage, name), stage.last().view, stage.last().frame);
  const by = (point: Point, dx: number, dy: number) => ({
    clientX: point.clientX + dx,
    clientY: point.clientY + dy,
  });
  /** The body of the node in the last scene, by its place. */
  const bodyOf = (stage: Stage, name: string) =>
    stage.last().bodies.find((b) => b.at.equals(placeOf(stage, name)))!;

  /** Takes the node and moves it, without a release. */
  async function take(stage: Stage, name: string, dx: number, dy: number) {
    const from = stage.at(name);
    const middle = drawn(stage, name);
    const grab = {
      x: (middle.x - from.clientX) / middle.scale,
      y: (middle.y - from.clientY) / middle.scale,
    };
    down(from);
    const to = by(from, dx, dy);
    move(to, 1);
    await frame();
    /** True while the taken point is under `point`. */
    const under = (point: Point) => {
      const now = drawn(stage, name);
      expect(now.x).toBeCloseTo(point.clientX + grab.x * now.scale);
      expect(now.y).toBeCloseTo(point.clientY + grab.y * now.scale);
    };
    return { from, to, under };
  }

  it('follows at its depth with the grab kept, and is pinned there', async () => {
    const stage = await enter();
    // A turned direction of view.
    drag(EMPTY, 80, -40);
    await frame();
    const depth = drawn(stage, 'Mixer').depth;
    const view = stage.last().view;
    const { state } = stage.input();
    /** True while a link starts at the node and its label is beside it. */
    const attached = () => {
      const node = drawn(stage, 'Mixer');
      expect(
        stage.last().strips.some(({ points: [first] }) => {
          return Math.hypot(first!.x - node.x, first!.y - node.y) < 1e-6;
        }),
      ).toBe(true);
      const [x] = overlayLabel('Mixer')
        .closest('[transform]')!
        .getAttribute('transform')!
        .match(/-?[\d.]+/g)!
        .map(Number);
      expect(x).toBeCloseTo(node.x, 0);
    };

    const { to, under } = await take(stage, 'Mixer', 90, -50);
    expect(host().classList).toContain('is-dragging');
    under(to);
    attached();
    expect(drawn(stage, 'Mixer').depth).toBeCloseTo(depth);
    expect(stage.last().view).toBe(view);

    fireEvent.wheel(host(), { deltaY: -100, ...to });
    await frame();
    under(to);
    for (const key of [{ key: 'ArrowLeft' }, { key: '+' }]) {
      const before = stage.last().view;
      fireEvent.keyDown(host(), key);
      await frame();
      expect(stage.last().view).not.toEqual(before);
      under(to);
    }
    act(() => reportStageSize({ width: 900, height: 600 }));
    await frame();
    under(to);

    const end = by(to, -20, 10);
    up(end);
    fireEvent.click(host(), { ...end, detail: 1 });
    await frame();
    under(end);
    const place = placeOf(stage, 'Mixer');
    const id = idOf(stage, 'Mixer');
    expect(stage.input().state.pins3D.get(id)).toEqual({
      x: place.x,
      y: place.y,
      z: place.z,
    });
    // The pins of 3D are all that the drag changes.
    expect({ ...stage.input().state, pins3D: state.pins3D }).toEqual(state);
    attached();
    expect(bodyOf(stage, 'Mixer').pinned).toBe(true);
    expect(stage.last().bodies.filter((b) => b.pinned)).toHaveLength(1);

    move(stage.at('Mixer'));
    await frame();
    await waitFor(() => expect(tooltip()!.textContent).toContain('Pinned'));

    // Turning and a run of the layout leave its place.
    drag(EMPTY, -60, 30);
    act(() =>
      stage.controller().callbacks.dispatch({
        type: 'setRepulsion',
        value: 800,
        final: true,
      }),
    );
    await act(() => pause(200));
    expect(placeOf(stage, 'Mixer')).toEqual(place);
  });

  it('is pinned by command where it stands, in 3D alone', async () => {
    const stage = await enter();
    const id = idOf(stage, 'Mixer');
    const { state } = stage.input();
    act(() => stage.page.graph.pin(id));
    await frame();
    const { x, y, z } = placeOf(stage, 'Mixer');
    expect(stage.input().state).toEqual({
      ...state,
      pins3D: new Map([[id, { x, y, z }]]),
    });
    expect(bodyOf(stage, 'Mixer').pinned).toBe(true);

    // Pinned already.
    const { pins3D } = stage.input().state;
    act(() => stage.page.graph.pin(id));
    await frame();
    expect(stage.input().state.pins3D).toBe(pins3D);
  });

  it('is no drag under 4 px', async () => {
    const stage = await enter();
    const from = stage.at('Mixer');

    down(from);
    move(by(from, 3, 0), 1);
    await frame();
    up(by(from, 3, 0));
    fireEvent.click(host(), { ...from, detail: 1 });
    await frame();

    expect(stage.input().state.pins3D.size).toBe(0);
    expect(stage.selected()).toBe('Mixer');
  });

  it.each([
    ['a lost pointer', () => fireEvent.pointerCancel(host(), { pointerId: 1 })],
    [
      'a lost capture',
      () => fireEvent.lostPointerCapture(host(), { pointerId: 1 }),
    ],
    ['the window left', () => fireEvent.blur(window)],
    [
      'a menu that opens',
      (stage: Stage) =>
        act(() =>
          stage.controller().callbacks.onNodeMenu(idOf(stage, 'Oven'), {
            x: 10,
            y: 10,
          }),
        ),
    ],
  ])('is dropped at %s', async (_name, end) => {
    const stage = await enter();
    const { to, under } = await take(stage, 'Mixer', 90, -50);

    end(stage);
    await frame();

    under(to);
    expect(stage.input().state.pins3D.size).toBe(1);
    expect(host().classList).not.toContain('is-dragging');
  });

  it.each([
    ['Escape', () => fireEvent.keyDown(host(), { key: 'Escape' })],
    [
      'the node being hidden',
      (stage: Stage) =>
        act(() =>
          stage.controller().callbacks.dispatch({
            type: 'hideNode',
            node: idOf(stage, 'Mixer'),
          }),
        ),
    ],
  ])('is put back by %s, and the gesture does no more', async (_name, stop) => {
    const stage = await enter();
    const before = placeOf(stage, 'Mixer');
    const { to } = await take(stage, 'Mixer', 90, -50);
    expect(placeOf(stage, 'Mixer')).not.toEqual(before);
    const view = stage.last().view;

    stop(stage);
    await frame();
    expect(placeOf(stage, 'Mixer')).toEqual(before);
    move(by(to, 50, 50), 1);
    up(by(to, 50, 50));
    fireEvent.click(host(), { ...to, detail: 1 });
    await frame();

    expect(stage.last().view).toBe(view);
    expect(stage.input().state.pins3D.size).toBe(0);
    expect(stage.selected()).toBeNull();
    expect(placeOf(stage, 'Mixer')).toEqual(before);
  });

  it('keeps its pin and its place when a second drag is escaped', async () => {
    const stage = await enter();
    drag(stage.at('Mixer'), 90, -50);
    await frame();
    const place = placeOf(stage, 'Mixer');
    const pins = stage.input().state.pins3D;

    const { to } = await take(stage, 'Mixer', -70, 40);
    fireEvent.keyDown(host(), { key: 'Escape' });
    up(to);
    await frame();

    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(stage.input().state.pins3D).toBe(pins);
  });

  it('is no click and no half of a double click when moved back', async () => {
    const stage = await enter();
    const trolley = idOf(stage, 'trolley');
    act(() =>
      stage.controller().callbacks.dispatch({
        type: 'hideNode',
        node: trolley,
      }),
    );
    await frame();
    const from = stage.at('Bakery');
    const before = placeOf(stage, 'Bakery');

    down(from);
    move(by(from, 40, 0), 1);
    await frame();
    move(from, 1);
    await frame();
    up(from);
    fireEvent.click(host(), { ...from, detail: 1 });
    await frame();

    expect(stage.selected()).toBeNull();
    expect(placeOf(stage, 'Bakery').distanceTo(before)).toBeCloseTo(0);

    click(from, 2);
    fireEvent.doubleClick(host(), { ...from, detail: 2 });
    await frame();
    expect(stage.input().view.shownNodes.has(trolley)).toBe(false);
  });

  it.each(['front', 'turned'])(
    'moves in the two dimensions facing the viewer, %s',
    async (direction) => {
      const stage = await enter();
      if (direction === 'turned') {
        drag(EMPTY, 130, -90);
        await frame();
      }
      const before = placeOf(stage, 'Mixer');
      const { right, up: upward } = screenAxes(stage.last().view);
      const ahead = right.clone().cross(upward);

      drag(stage.at('Mixer'), 90, -50);
      await frame();

      const moved = placeOf(stage, 'Mixer').sub(before);
      expect(moved.dot(ahead)).toBeCloseTo(0);
      expect(moved.dot(right)).toBeGreaterThan(10);
      expect(moved.dot(upward)).toBeGreaterThan(10);
      if (direction === 'front') expect(moved.z).toBeCloseTo(0);
    },
  );

  it('keeps its x, y and z through all that follows a drop', async () => {
    const stage = await enter();
    const send = async (action: unknown) => {
      act(() => stage.controller().callbacks.dispatch(action));
      await frame();
    };
    const to2D = async () => {
      fireEvent.click(viewButton('3D view'));
      await frame();
    };
    const places2D = () =>
      nodes2D().map((n) => [label(n), n.getAttribute('transform')]);
    await send({ type: 'pinNode', node: idOf(stage, 'Oven') });
    await to2D();
    const flat = places2D();
    const { pins } = stage.input().state;
    await stage.to3D();

    drag(EMPTY, 80, -40);
    await frame();
    drag(stage.at('Mixer'), 90, -50);
    await frame();
    const place = placeOf(stage, 'Mixer');
    const stays = (after: string) => {
      expect(placeOf(stage, 'Mixer'), after).toEqual(place);
      expect(bodyOf(stage, 'Mixer'), after).toBeDefined();
    };

    // The drag of 3D leaves the places and pins of 2D.
    await to2D();
    expect(places2D()).toEqual(flat);
    expect(stage.input().state.pins).toBe(pins);
    await stage.to3D();
    stays('2D and back');

    drag(EMPTY, -120, 70);
    await frame();
    stays('a turn');
    fireEvent.wheel(host(), { deltaY: -200, clientX: 200, clientY: 150 });
    fireEvent.click(viewButton('Zoom out'));
    await frame();
    stays('a zoom');
    fireEvent.click(viewButton('Fit'));
    await send({ type: 'setRepulsion', value: 900, final: true });
    stays('a settled run');

    const mixer = idOf(stage, 'Mixer');
    await send({ type: 'focusNode', node: idOf(stage, 'slicer') });
    expect(stage.input().view.shownNodes.has(mixer)).toBe(false);
    await send({ type: 'showFullGraph' });
    stays('a focus and back');
    await send({ type: 'hideNode', node: mixer });
    await send({ type: 'bringAllBack' });
    stays('hidden and brought back');
  });

  it('lets the others adjust in three dimensions while pinned ones stay', async () => {
    setReducedMotion(false);
    const stage = await enter();
    drag(stage.at('Oven'), 50, 40);
    await frame();
    const oven = placeOf(stage, 'Oven');

    const { to } = await take(stage, 'Mixer', 150, -90);
    const cooler = placeOf(stage, 'Cooler');
    await act(() => pause(300));
    const adjusted = placeOf(stage, 'Cooler');
    expect(adjusted.x).not.toBe(cooler.x);
    expect(adjusted.y).not.toBe(cooler.y);
    expect(adjusted.z).not.toBe(cooler.z);
    expect(placeOf(stage, 'Oven')).toEqual(oven);

    up(to);
    await frame();
    const mixer = placeOf(stage, 'Mixer');
    await act(() => pause(300));
    expect(placeOf(stage, 'Mixer')).toEqual(mixer);
    expect(placeOf(stage, 'Oven')).toEqual(oven);
  });

  it.each(['a switch to 2D', 'a lost drawing'])(
    'pins nothing at %s during the drag',
    async (end) => {
      const stage = await enter();
      await take(stage, 'Mixer', 90, -50);

      if (end === 'a switch to 2D') fireEvent.click(viewButton('3D view'));
      else act(() => stage.picture().lose(new Error('lost')));
      await frame();
      // The lost drawing is logged.
      consoleError.mockReset();
      // The release, without which the page waits with the switch.
      fireEvent.pointerUp(window, { pointerId: 1, button: 0, buttons: 0 });
      await stage.to3D();

      expect(stage.input().state.pins3D.size).toBe(0);
    },
  );

  it('goes on under another button, which opens no menu', async () => {
    const stage = await enter();
    const { to, under } = await take(stage, 'Mixer', 60, 0);

    move(to, 3);
    fireEvent.contextMenu(host(), { ...to, button: 2 });
    down(to, { button: 2, buttons: 3 });
    const on = by(to, 30, 30);
    move(on, 1);
    await frame();

    expect(menu()).toBeNull();
    under(on);
    up(on);
    await frame();
    expect(stage.input().state.pins3D.size).toBe(1);
  });

  it('is moved alone with reduced motion, and pans with the middle button', async () => {
    setReducedMotion(true);
    const stage = await enter();
    const others = () => [placeOf(stage, 'Oven'), placeOf(stage, 'Cooler')];
    const before = others();

    const { to } = await take(stage, 'Mixer', 90, -50);
    up(to);
    await frame();
    expect(others()).toEqual(before);
    const place = placeOf(stage, 'Mixer');

    const { view } = stage.last();
    drag(stage.at('Mixer'), 60, 20, { button: 1, buttons: 4 });
    await frame();
    expect(stage.last().view.turn).toBe(view.turn);
    expect(stage.last().view.centre.distanceTo(view.centre)).toBeGreaterThan(0);
    expect(placeOf(stage, 'Mixer')).toEqual(place);

    fireEvent.click(viewButton('Unpin all'));
    await frame();
    expect(placeOf(stage, 'Mixer')).not.toEqual(place);
    expect(stage.last().bodies.some((b) => b.pinned)).toBe(false);
  });

  describe('several selected nodes', () => {
    const SHIFT = { shiftKey: true };
    const several = (max = 3) =>
      enter(bakery(), { settings: { selection: { max } } });
    const names = ({ input, nameOf }: Stage) =>
      input().state.selected.map(nameOf);
    /** Selects the first plainly and the others with Shift. */
    const select = async (stage: Stage, ...nodes: string[]) => {
      for (const [i, name] of nodes.entries()) {
        click(stage.at(name), 1, i === 0 ? {} : SHIFT);
        await frame();
      }
    };

    it('are chosen with Shift, each with its ring and label', async () => {
      const stage = await several();
      act(() =>
        stage
          .controller()
          .callbacks.dispatch({ type: 'setNodeLabels', on: false }),
      );
      await select(stage, 'Mixer', 'Oven', 'Machine');
      expect(names(stage)).toEqual(['Mixer', 'Oven', 'Machine']);
      expect(
        rings()
          .map(({ transform }) => transform)
          .sort(),
      ).toEqual(
        ['Mixer', 'Oven', 'Machine']
          .map((name) => drawn(stage, name))
          .map(({ x, y }) => `translate(${x},${y})`)
          .sort(),
      );
      expect(overlayTexts()).toEqual(['Machine', 'Mixer', 'Oven']);

      // Neither the background nor a drag with Shift alters them; the drag pans.
      click(EMPTY, 1, SHIFT);
      const { centre } = stage.last().view;
      const from = stage.at('Oven');
      drag(from, 60, 0, SHIFT);
      fireEvent.click(host(), { ...from, detail: 1, ...SHIFT });
      await frame();
      expect(stage.last().view.centre).not.toEqual(centre);
      expect(stage.input().state.pins3D.size).toBe(0);
      expect(names(stage)).toEqual(['Mixer', 'Oven', 'Machine']);

      click(stage.at('Mixer'), 1, SHIFT);
      await frame();
      expect(names(stage)).toEqual(['Oven', 'Machine']);
      expect(rings()).toHaveLength(2);
      click(stage.at('Oven'));
      await frame();
      expect(names(stage)).toEqual(['Oven']);
    });

    it('are not to be had with a maximum of 1', async () => {
      const stage = await several(1);
      await select(stage, 'Mixer', 'Oven');
      expect(names(stage)).toEqual(['Oven']);
      click(EMPTY, 1, SHIFT);
      await frame();
      expect(names(stage)).toEqual([]);
    });

    it('move by one offset facing the viewer, and are pinned together', async () => {
      const stage = await several();
      drag(EMPTY, 80, -40);
      await frame();
      await select(stage, 'Oven', 'Mixer');
      const nodes = ['Mixer', 'Oven'];
      const before = nodes.map((name) => placeOf(stage, name));
      const { right, up: upward } = screenAxes(stage.last().view);
      const offsets = () =>
        nodes.map((name, i) => placeOf(stage, name).sub(before[i]!));

      const { to, under } = await take(stage, 'Mixer', 90, -50);
      fireEvent.wheel(host(), { deltaY: -100, ...to, buttons: 1 });
      await frame();
      under(to);
      // By command nothing is pinned that is being moved.
      act(() => stage.page.graph.pin(idOf(stage, 'Oven')));
      expect(stage.input().state.pins3D.size).toBe(0);
      up(to);
      await frame();

      const [held, other] = offsets();
      expect(held!.length()).toBeGreaterThan(10);
      expect(held!.dot(right.clone().cross(upward))).toBeCloseTo(0);
      expect(other!.distanceTo(held!)).toBeCloseTo(0);
      const { pins3D } = stage.input().state;
      expect([...pins3D.keys()].map(stage.nameOf).sort()).toEqual(nodes);
      for (const name of nodes) {
        const { x, y, z } = placeOf(stage, name);
        expect(pins3D.get(idOf(stage, name))).toEqual({ x, y, z });
      }

      // A node that is not selected moves alone.
      drag(stage.at('Machine'), 40, 30);
      await frame();
      expect(offsets()[1]!.distanceTo(other!)).toBeCloseTo(0);
      expect(stage.input().state.pins3D.size).toBe(3);
    });

    it.each([
      ['Escape', () => fireEvent.keyDown(host(), { key: 'Escape' })],
      [
        'one of them that goes',
        (stage: Stage) =>
          act(() =>
            stage.controller().callbacks.dispatch({
              type: 'hideNode',
              node: idOf(stage, 'Oven'),
            }),
          ),
      ],
    ])('are all put back by %s, with nothing pinned', async (_name, stop) => {
      const stage = await several();
      await select(stage, 'Oven', 'Machine', 'Mixer');
      const nodes = ['Mixer', 'Machine'];
      const before = nodes.map((name) => placeOf(stage, name));
      const { to } = await take(stage, 'Mixer', 90, -50);
      expect(placeOf(stage, 'Machine')).not.toEqual(before[1]);

      stop(stage);
      await frame();
      up(to);
      await frame();

      expect(nodes.map((name) => placeOf(stage, name))).toEqual(before);
      expect(stage.input().state.pins3D.size).toBe(0);
    });
  });

  describe('fingers', () => {
    const put = (id: number, { clientX, clientY }: Point) =>
      land(id, host(), clientX, clientY);
    const slideTo = (id: number, { clientX, clientY }: Point) =>
      slide(id, clientX, clientY);
    const tap = async (point: Point, second?: Point) => {
      put(1, point);
      if (second !== undefined) put(2, second);
      lift(1);
      if (second !== undefined) lift(2);
      await frame();
    };
    const pins = (stage: Stage) =>
      [...stage.input().state.pins3D.keys()].map(stage.nameOf).sort();
    /** Nothing is left of the pointer. */
    const expectCalm = () => {
      expect(tooltip()).toBeNull();
      expect(host().classList).not.toContain('is-over-node');
      expect(host().classList).not.toContain('is-dragging');
      expect(host().classList).not.toContain('is-turning');
    };

    it('select, clear and expand by a tap, on a node or near it', async () => {
      const stage = await enter();
      await tap(stage.at('Mixer'));
      expect(stage.selected()).toBe('Mixer');
      expectCalm();
      await tap(EMPTY);
      expect(stage.selected()).toBeNull();

      // Below the lowest, where no other is nearer.
      const lowest = labels()
        .map((name) => ({ name, ...drawn(stage, name) }))
        .sort((a, b) => b.y - a.y)[0]!;
      const { radius } = stage
        .controller()
        .engine.node(idOf(stage, lowest.name));
      const under = {
        clientX: lowest.x,
        clientY: lowest.y + radius * lowest.scale + 10,
      };
      click(under);
      await frame();
      expect(stage.selected()).toBeNull();
      await tap(under);
      expect(stage.selected()).toBe(lowest.name);

      const trolley = idOf(stage, 'trolley');
      act(() =>
        stage
          .controller()
          .callbacks.dispatch({ type: 'hideNode', node: trolley }),
      );
      await frame();
      const bakery = stage.at('Bakery');
      await tap(bakery);
      await tap(bakery);
      expect(stage.input().view.shownNodes.has(trolley)).toBe(true);
    });

    it('open the menu by a long press, which a tap only closes', async () => {
      const stage = await enter();
      const from = stage.at('Oven');
      put(1, from);
      await act(() => pause(550));
      expect(menuName()).toBe('Actions for Oven');
      fireEvent.contextMenu(host(), from);
      lift(1);
      await frame();
      expect(menuName()).toBe('Actions for Oven');
      expect(stage.selected()).toBeNull();

      await tap(stage.at('Mixer'));
      expect(menu()).toBeNull();
      expect(stage.selected()).toBeNull();
    });

    it('move and pin a node, and those that two fingers select', async () => {
      const stage = await enter(bakery(), {
        settings: { selection: { max: 3 } },
      });
      const from = stage.at('Machine');
      const before = placeOf(stage, 'Machine');
      put(1, from);
      slideTo(1, by(from, 40, 20));
      await frame();
      expect(host().classList).toContain('is-dragging');
      lift(1);
      await frame();
      expect(placeOf(stage, 'Machine')).not.toEqual(before);
      expect(pins(stage)).toEqual(['Machine']);
      expect(stage.selected()).toBeNull();
      expectCalm();

      await tap(stage.at('Mixer'), EMPTY);
      await tap(stage.at('Oven'), EMPTY);
      expect(rings()).toHaveLength(2);
      const places = ['Mixer', 'Oven'].map((name) => placeOf(stage, name));
      const mixer = stage.at('Mixer');
      put(1, mixer);
      slideTo(1, by(mixer, 30, 30));
      lift(1);
      await frame();
      const [one, two] = ['Mixer', 'Oven'].map((name, i) =>
        placeOf(stage, name).sub(places[i]!),
      );
      expect(one!.length()).toBeGreaterThan(5);
      expect(two!.distanceTo(one!)).toBeCloseTo(0);
      expect(pins(stage)).toEqual(['Machine', 'Mixer', 'Oven']);
    });

    it.each([
      ['a second finger', () => put(2, EMPTY)],
      ['the system', () => breakOff(1)],
      ['the window left', () => fireEvent.blur(window)],
    ])('put a node back unpinned at %s', async (_, end) => {
      const stage = await enter();
      const before = placeOf(stage, 'Mixer');
      const from = stage.at('Mixer');
      put(1, from);
      slideTo(1, by(from, 60, 20));
      await frame();
      expect(placeOf(stage, 'Mixer')).not.toEqual(before);
      end();
      await frame();
      expect(placeOf(stage, 'Mixer')).toEqual(before);
      expect(pins(stage)).toEqual([]);
      expectCalm();
    });

    it('turn with one, and pan and zoom with two', async () => {
      const stage = await enter();
      const { turn } = stage.last().view;
      put(1, EMPTY);
      slideTo(1, by(EMPTY, 60, 30));
      lift(1);
      await frame();
      const start = stage.last().view;
      expect(start.turn.equals(turn)).toBe(false);

      // From a node, which stays.
      const from = stage.at('Mixer');
      const before = placeOf(stage, 'Mixer');
      put(1, from);
      put(2, by(from, 100, 0));
      slideTo(2, by(from, 120, 0));
      slideTo(1, by(from, 0, 30));
      slideTo(2, by(from, 120, 30));
      await frame();
      const panned = stage.last().view;
      expect(panned.turn).toBe(start.turn);
      expect(panned.centre).not.toEqual(start.centre);
      slideTo(2, by(from, 180, 30));
      await frame();
      expect(stage.last().view.k / panned.k).toBeCloseTo(1.5);
      slideTo(2, by(from, 9000, 30));
      await frame();
      expect(stage.last().view.k).toBe(stage.input().settings.zoom.max);
      lift(1);
      lift(2);
      await frame();
      expect(placeOf(stage, 'Mixer')).toEqual(before);
      expect(pins(stage)).toEqual([]);
      expect(stage.selected()).toBeNull();
    });

    it('turn from close beside a node, which a tap would mean', async () => {
      const stage = await enter();
      const lowest = labels()
        .map((name) => ({ name, ...drawn(stage, name) }))
        .sort((a, b) => b.y - a.y)[0]!;
      const { radius } = stage
        .controller()
        .engine.node(idOf(stage, lowest.name));
      const under = {
        clientX: lowest.x,
        clientY: lowest.y + radius * lowest.scale + 8,
      };
      const before = placeOf(stage, lowest.name);
      const { turn } = stage.last().view;
      put(1, under);
      slideTo(1, by(under, 60, 0));
      lift(1);
      await frame();
      expect(stage.last().view.turn.equals(turn)).toBe(false);
      expect(placeOf(stage, lowest.name)).toEqual(before);
      expect(pins(stage)).toEqual([]);
    });

    it('leave a pen to move and pin a node as the mouse does', async () => {
      const stage = await enter();
      drag(stage.at('Mixer'), 60, 20, { pointerType: 'pen' });
      await frame();
      expect(pins(stage)).toEqual(['Mixer']);
    });

    it('pin nothing when the 3D graph goes meanwhile', async () => {
      const stage = await enter();
      const from = stage.at('Mixer');
      put(1, from);
      slideTo(1, by(from, 60, 20));
      const dispatch = vi.spyOn(stage.controller().callbacks, 'dispatch');
      stage.page.unmount();
      lift(1);
      expect(dispatch).not.toHaveBeenCalled();
    });
  });
});

describe('the gesture hint and the first use', () => {
  const hint = () => document.querySelector('.sfg-gesture-hint');

  it('stays through what the page does itself and what uses nothing', async () => {
    const { at, last } = await enter();
    expect(hint()).not.toBeNull();

    move(at('Mixer'));
    move(EMPTY);
    act(() => host().focus());
    fireEvent.keyDown(host(), { key: 'q' });
    const before = last();
    act(() => reportStageSize({ width: 800, height: 600 }));
    await frame();

    expect(last()).not.toBe(before);
    expect(hint()).not.toBeNull();
  });

  it('goes at a click on a node, which still selects it', async () => {
    const { at, selected } = await enter();

    click(at('Mixer'));
    await frame();

    expect(hint()).toBeNull();
    expect(selected()).toBe('Mixer');
  });

  it.each([
    ['primary', 0, 1],
    ['middle', 1, 4],
    ['right', 2, 2],
  ])('goes at a press of the %s button', async (_name, button, buttons) => {
    await enter();

    down(EMPTY, { button, buttons });

    await frame();
    expect(hint()).toBeNull();
    up(EMPTY, { button });
  });

  it('goes at the wheel', async () => {
    await enter();

    fireEvent.wheel(host(), { deltaY: -100, clientX: 200, clientY: 150 });
    await frame();
    expect(hint()).toBeNull();
  });

  it('goes at an arrow key', async () => {
    await enter();

    fireEvent.keyDown(host(), { key: 'ArrowLeft' });
    await frame();
    expect(hint()).toBeNull();
  });

  it.each(['Zoom in', 'Zoom out', 'Fit', 'Centre view'])(
    'goes at the button "%s"',
    async (name) => {
      await enter();

      fireEvent.click(viewButton(name));
      await frame();
      expect(hint()).toBeNull();
    },
  );
});

describe('a node moved with the keyboard', () => {
  type Stage = Awaited<ReturnType<typeof enter>>;
  const idOf = ({ controller }: Stage, name: string) =>
    [...controller().graph.nodes.values()].find((n) => n.label === name)!.id;
  const placeOf = (stage: Stage, name: string) => {
    const { x, y, z } = stage.controller().engine.node(idOf(stage, name));
    return new Vector3(x, y, z);
  };
  const onScreen = (stage: Stage, name: string) =>
    project(placeOf(stage, name), stage.last().view, stage.last().frame);
  const press = async (name: string, init: KeyboardEventInit = {}) => {
    const passed = fireEvent.keyDown(host(), { key: name, ...init });
    await frame();
    return passed;
  };
  /** Selects a node, gives the graph the keys and picks the node up. */
  async function pickUp(stage: Stage, name: string) {
    click(stage.at(name));
    await frame();
    act(() => host().focus());
    await press('m');
    expect(announced()).toBe(`Picked up ${name}`);
  }
  /** The nodes the layout holds in place that have no pin of 3D. */
  const fixedWithoutPin = ({ controller, input }: Stage) =>
    [...controller().graph.nodes.keys()].filter((id) => {
      const { fx } = controller().engine.node(id) as { fx?: number | null };
      return fx != null && !input().state.pins3D.has(id);
    });
  const STEPS_ON_SCREEN = [
    ['ArrowRight', 10, 0],
    ['ArrowDown', 0, 10],
    ['ArrowLeft', -10, 0],
    ['ArrowUp', 0, -10],
  ] as const;

  it.each(['front', 'turned and zoomed'])(
    'moves 10 px on screen at its depth for each arrow, %s',
    async (direction) => {
      const stage = await enter();
      if (direction !== 'front') {
        drag(EMPTY, 80, -40);
        await frame();
        const { k } = stage.last().view;
        fireEvent.wheel(host(), { deltaY: -100, ...stage.at('Mixer') });
        await frame();
        expect(stage.last().view.k).toBeGreaterThan(k);
      }
      await pickUp(stage, 'Mixer');
      const view = stage.last().view;
      const { right, up: upward } = screenAxes(view);
      const ahead = right.clone().cross(upward);
      const start = placeOf(stage, 'Mixer');

      for (const [name, dx, dy] of STEPS_ON_SCREEN) {
        const before = onScreen(stage, 'Mixer');
        // Well inside the stage, so that the step asks for no pan.
        expect(before.x).toBeGreaterThan(FOCUS_MARGIN + 10);
        expect(before.x).toBeLessThan(STAGE_SIZE.width - FOCUS_MARGIN - 10);
        expect(before.y).toBeGreaterThan(FOCUS_MARGIN + 10);
        expect(before.y).toBeLessThan(STAGE_SIZE.height - FOCUS_MARGIN - 10);
        // A held key goes on moving.
        expect(await press(name, { repeat: name === 'ArrowDown' })).toBe(false);
        const after = onScreen(stage, 'Mixer');
        expect(after.x - before.x, name).toBeCloseTo(dx);
        expect(after.y - before.y, name).toBeCloseTo(dy);
        expect(after.depth).toBeCloseTo(before.depth);
        expect(placeOf(stage, 'Mixer').sub(start).dot(ahead)).toBeCloseTo(0);
        expect(stage.last().view).toBe(view);
      }
    },
  );

  it('is pinned by Enter where it lies, while the others go on', async () => {
    setReducedMotion(false);
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    const { state } = stage.input();
    await press('ArrowRight');
    const place = placeOf(stage, 'Mixer');
    await act(() => pause(200));
    expect(placeOf(stage, 'Mixer')).toEqual(place);

    expect(await press('Enter')).toBe(false);

    expect(announced()).toBe('Dropped Mixer, pinned');
    const id = idOf(stage, 'Mixer');
    expect([...stage.input().state.pins3D]).toEqual([
      [id, { x: place.x, y: place.y, z: place.z }],
    ]);
    expect({ ...stage.input().state, pins3D: state.pins3D }).toEqual(state);
    await act(() => pause(200));
    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(fixedWithoutPin(stage)).toEqual([]);
    // The node is out of the hand: Enter is left alone, arrows turn.
    expect(await press('Enter')).toBe(true);
    const { view } = stage.last();
    await press('ArrowRight');
    expect(stage.last().view.turn.angleTo(view.turn)).toBeCloseTo(Math.PI / 12);
    expect(placeOf(stage, 'Mixer')).toEqual(place);
  });

  it.each(['free', 'pinned'])(
    'goes back exactly on Escape, %s as before',
    async (before) => {
      const stage = await enter();
      if (before === 'pinned') {
        drag(stage.at('Mixer'), 60, -30);
        await frame();
      }
      await pickUp(stage, 'Mixer');
      const place = placeOf(stage, 'Mixer');
      const { state } = stage.input();
      await press('ArrowLeft');
      await press('ArrowUp');
      expect(placeOf(stage, 'Mixer')).not.toEqual(place);

      await press('Escape');

      expect(announced()).toBe('Move cancelled');
      expect(placeOf(stage, 'Mixer')).toEqual(place);
      expect(stage.input().state).toBe(state);
      expect(state.pins3D.size).toBe(before === 'pinned' ? 1 : 0);
      expect(fixedWithoutPin(stage)).toEqual([]);
      // That Escape did no more: the node is still selected.
      expect(stage.selected()).toBe('Mixer');
    },
  );

  it('keeps the other graph keys still while it is picked up', async () => {
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    const { state } = stage.input();
    const { view } = stage.last();
    const place = placeOf(stage, 'Mixer');

    for (const name of ['f', 'e', 'c', 'h', 'Delete', 'Backspace', 'r', 'm']) {
      expect(await press(name), name).toBe(false);
    }
    for (const name of ['+', '-', '0', 'ContextMenu']) await press(name);
    await press('ArrowLeft', { shiftKey: true });

    expect(stage.input().state).toBe(state);
    expect(stage.last().view).toBe(view);
    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(menu()).toBeNull();
    expect(announced()).toBe('Picked up Mixer');
  });

  it('pans to keep the node inside the stage', async () => {
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    const { view } = stage.last();

    for (let i = 0; i < 150; i += 1) {
      fireEvent.keyDown(host(), { key: 'ArrowRight' });
    }
    await frame();

    const edge = STAGE_SIZE.width - FOCUS_MARGIN;
    expect(onScreen(stage, 'Mixer').x).toBeCloseTo(edge);
    expect(stage.last().view.turn).toBe(view.turn);
    expect(stage.last().view.k).toBe(view.k);
    expect(stage.last().view.centre.distanceTo(view.centre)).toBeGreaterThan(0);
    const panned = stage.last().view;
    await press('ArrowLeft');
    expect(stage.last().view).toBe(panned);
    expect(onScreen(stage, 'Mixer').x).toBeCloseTo(edge - 10);
  });

  const ENDS: [string, (stage: Stage) => unknown][] = [
    ['the loss of focus', () => act(() => host().blur())],
    ['the window left', () => fireEvent.blur(window)],
    ['a press on the graph', () => down(EMPTY)],
    ['a right press', () => down(EMPTY, { button: 2, buttons: 2 })],
    [
      'a menu that opens',
      (stage) =>
        act(() =>
          stage.controller().callbacks.onNodeMenu(idOf(stage, 'Oven'), {
            x: 10,
            y: 10,
          }),
        ),
    ],
  ];

  it.each(ENDS)('is dropped and pinned at %s', async (_name, end) => {
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    await press('ArrowRight');
    const place = placeOf(stage, 'Mixer');

    end(stage);
    await frame();

    const id = idOf(stage, 'Mixer');
    expect(stage.input().state.pins3D.get(id)).toEqual({
      x: place.x,
      y: place.y,
      z: place.z,
    });
    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(fixedWithoutPin(stage)).toEqual([]);
  });

  it.each([
    ...ENDS,
    ['Enter', () => fireEvent.keyDown(host(), { key: 'Enter' })] as const,
  ])('stays as it was without a move at %s', async (_name, end) => {
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    const said = vi.spyOn(stage.controller().callbacks, 'announce');
    const place = placeOf(stage, 'Mixer');

    end(stage);
    await frame();

    expect(said).toHaveBeenCalledWith('Move cancelled');
    expect(stage.input().state.pins3D.size).toBe(0);
    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(fixedWithoutPin(stage)).toEqual([]);
  });

  it('is put back when it is hidden meanwhile', async () => {
    const stage = await enter();
    await pickUp(stage, 'Mixer');
    const said = vi.spyOn(stage.controller().callbacks, 'announce');
    const place = placeOf(stage, 'Mixer');
    await press('ArrowRight');

    act(() =>
      stage.controller().callbacks.dispatch({
        type: 'hideNode',
        node: idOf(stage, 'Mixer'),
      }),
    );
    await frame();

    expect(said).toHaveBeenCalledWith('Move cancelled');
    expect(placeOf(stage, 'Mixer')).toEqual(place);
    expect(stage.input().state.pins3D.size).toBe(0);
    expect(fixedWithoutPin(stage)).toEqual([]);
    expect(await press('Enter')).toBe(true);
  });

  it.each(['a switch to 2D', 'a lost drawing'])(
    'pins nothing at %s',
    async (end) => {
      const stage = await enter();
      await pickUp(stage, 'Mixer');
      await press('ArrowRight');

      if (end === 'a switch to 2D') fireEvent.click(viewButton('3D view'));
      else act(() => stage.picture().lose(new Error('lost')));
      await frame();
      // The lost drawing is logged.
      consoleError.mockReset();
      await stage.to3D();

      expect(stage.input().state.pins3D.size).toBe(0);
      expect(fixedWithoutPin(stage)).toEqual([]);
      act(() => host().focus());
      expect(await press('Enter')).toBe(true);
    },
  );

  it('unpins with R in 3D and leaves the pins of 2D', async () => {
    const stage = await enter();
    const mixer = idOf(stage, 'Mixer');
    act(() =>
      stage.controller().callbacks.dispatch({ type: 'pinNode', node: mixer }),
    );
    await frame();
    const { pins } = stage.input().state;
    expect(pins.has(mixer)).toBe(true);
    await pickUp(stage, 'Mixer');
    await press('ArrowRight');
    await press('Enter');
    expect(stage.input().state.pins3D.has(mixer)).toBe(true);

    expect(await press('r')).toBe(false);

    expect(stage.input().state.pins3D.size).toBe(0);
    expect(stage.input().state.pins).toBe(pins);
    expect(fixedWithoutPin(stage)).toEqual([]);
  });

  it('says that a node too near to be drawn is not shown', async () => {
    const stage = await enter();
    // A quarter turn puts the width of the graph in depth; then zoom in full.
    drag(EMPTY, 225, 0);
    fireEvent.wheel(host(), { deltaY: -100_000, clientX: 500, clientY: 350 });
    await frame();
    const { view, frame: at } = stage.last();
    const near = [...stage.input().view.shownNodes].find((id) => {
      const { x, y, z, body } = stage.controller().engine.node(id);
      const { depth } = project(new Vector3(x, y, z), view, at);
      return depth - body < nearLimit(at);
    })!;
    act(() =>
      stage.controller().callbacks.dispatch({
        type: 'selectNode',
        node: near,
      }),
    );
    await frame();
    const { state } = stage.input();

    await press('m');

    expect(announced()).toBe(`${stage.nameOf(near)} is not shown.`);
    expect(stage.input().state).toBe(state);
    expect(await press('Enter')).toBe(true);
    expect(fixedWithoutPin(stage)).toEqual([]);
  });
});

describe('no menu from a gesture, also after its end', () => {
  const later = (to: Point) =>
    fireEvent.contextMenu(host(), { ...to, button: 2 });

  it.each(['a moved node', 'a turn', 'an escaped move'])(
    'opens nothing after %s until the next press',
    async (gesture) => {
      const { at, controller } = await enter();
      const from = gesture === 'a turn' ? EMPTY : at('Mixer');
      const to = { clientX: from.clientX + 60, clientY: from.clientY - 20 };
      const opened = vi.spyOn(controller().callbacks, 'onNodeMenu');

      down(from);
      move(to, 1);
      if (gesture === 'an escaped move') {
        fireEvent.keyDown(host(), { key: 'Escape' });
      }
      // A second button, released after the primary one. Its press also ends
      // what the rule for a `contextmenu` from the keyboard would refuse.
      move(to, 3);
      down(to, { button: 2, buttons: 3 });
      await frame();
      up(to, { buttons: 2 });
      move(to, 2);
      move(to, 0);
      await frame();

      // Where a node is now, so that only the rule keeps the menu shut.
      expect(later(at('Oven'))).toBe(false);
      await frame();
      expect(opened).not.toHaveBeenCalled();
      expect(menu()).toBeNull();

      rightClick(at('Oven'), 'release');
      await frame();
      expect(menuName()).toBe('Actions for Oven');
      rightClick(at('Mixer'));
      await frame();
      expect(menuName()).toBe('Actions for Mixer');
    },
  );

  it('still opens the menu by the menu key after a gesture', async () => {
    const { at } = await enter();
    click(at('Oven'));
    await frame();
    drag(EMPTY, 60, -20);
    act(() => host().focus());
    await frame();

    fireEvent.keyDown(host(), { key: 'ContextMenu' });
    await frame();

    expect(menuName()).toBe('Actions for Oven');
  });
});

describe('the search card in 3D', () => {
  type Stage = Awaited<ReturnType<typeof enter>>;
  const find = async (name: string) => {
    const field = screen.getByRole('combobox', { name: 'Search nodes' });
    fireEvent.change(field, { target: { value: name } });
    await frame();
    act(() => field.focus());
    fireEvent.keyDown(field, { key: 'Enter' });
    await frame();
  };
  const showIt = async () => {
    const button = screen.getByRole('button', { name: 'Show it' });
    act(() => button.focus());
    fireEvent.click(button);
    await frame();
  };
  const expectCentred = ({ controller, last }: Stage, name: string) => {
    const id = [...controller().graph.nodes.values()].find(
      ({ label }) => label === name,
    )!.id;
    const { x, y, z } = controller().engine.node(id);
    const at = project(new Vector3(x, y, z), last().view, last().frame);
    expect(at.x).toBeCloseTo(STAGE_SIZE.width / 2);
    // The middle of the free region, between 12 and 88 px.
    expect(at.y).toBeCloseTo((12 + STAGE_SIZE.height - 88) / 2);
  };

  it('highlights and centres, and "Show it" ends a focus', async () => {
    const stage = await enter();
    const { page, selected, input, nameOf } = stage;
    await find('Mixer');
    expect(selected()).toBe('Mixer');
    expect(nameOf(input().state.highlight!)).toBe('Mixer');
    expectCentred(stage, 'Mixer');

    act(() => page.graph.focus('mixer'));
    await frame();
    await find('Packer');
    expect(input().view.shownNodes.has('packer')).toBe(false);
    await showIt();
    expect(input().state.focus).toBeNull();
    expect(input().view.shownNodes.has('packer')).toBe(true);
    expectCentred(stage, 'Packer');
    // The button that had the focus is gone.
    expect(document.activeElement).toBe(host());
    expect(page.graph.state().mode).toBe('3d');
  });

  it.each(['highlight', 'focus'] as const)(
    'reveals a filtered node with %s',
    async (onChoose) => {
      const onReveal = vi.fn();
      const stage = await enter(bakery(), {
        search: { onChoose },
        isVisible: ({ id }) => id !== 'oven',
        onReveal,
      });
      const { page, input, last } = stage;
      const bodies = last().bodies.length;
      await find('Oven');
      expect(last().bodies).toHaveLength(bodies);
      await showIt();
      // The application's filter yields later.
      await page.set({ isVisible: () => true });
      await frame();

      expect(onReveal).toHaveBeenCalledOnce();
      expect(input().view.shownNodes.has('oven')).toBe(true);
      expect(input().state.focus !== null).toBe(onChoose === 'focus');
      expect(document.activeElement).toBe(host());
      if (onChoose === 'highlight') expectCentred(stage, 'Oven');
    },
  );

  it("focuses with onChoose 'focus'", async () => {
    const { input, selected } = await enter(bakery(), {
      search: { onChoose: 'focus' },
    });
    await find('Mixer');
    expect(selected()).toBe('Mixer');
    expect(input().state.focus).not.toBeNull();
    expect(input().state.highlight).toBeNull();
    expect(host().classList.contains('is-shown')).toBe(true);
  });
});

describe('new data with another size or form in 3D', () => {
  it('moves nothing for a form, and makes room for a size', async () => {
    const data = bakery();
    const stage = await enter(data);
    const places = () =>
      [...stage.input().view.shownNodes].map((id) => {
        const { x, y, z } = stage.controller().engine.node(id);
        return [id, x, y, z];
      });
    const altered = (change: Partial<GraphNode>) =>
      data.nodes.map((node) =>
        node.id === 'mixer' ? { ...node, ...change } : node,
      );
    const before = places();

    await stage.page.set({ nodes: altered({ shape3D: 'cube' }) });
    await frame();
    expect(places()).toEqual(before);

    await stage.page.set({ nodes: altered({ size: 90 }) });
    await frame();
    await waitFor(() => expect(places()).not.toEqual(before));
  });
});

describe('tiles', () => {
  it('are handed over with their colours and follow new data', async () => {
    const data = bakery();
    const tiled = (fill: string, ...ids: string[]) =>
      data.nodes.map((node) =>
        ids.includes(node.id)
          ? { ...node, shape: handShape(fill), pattern: 'dot' as const }
          : node,
      );
    const stage = await enter({
      ...data,
      nodes: tiled('#0000ff', 'mixer', 'oven'),
    });
    const given = () => [...stage.picture().solids.at(-1)!];
    const uses = () => given().map(([, use]) => use);
    const drawn = () => stage.last().bodies.filter(({ solid }) => solid);

    expect(uses()).toEqual([{ nodes: 2, colours: [[0, 0, 1]] }]);
    expect(drawn().map(({ solid }) => solid)).toEqual([
      given()[0]![0],
      given()[0]![0],
    ]);
    // The pattern is not on a tile.
    expect(drawn().map(({ mark }) => mark)).toEqual([null, null]);
    expect(stage.last().thickness).toBe(4);

    // What a colour lets through is dropped, and not mixed with the background.
    const thin = 'rgba(255, 0, 0, 0.5)';
    await stage.page.set({ nodes: tiled(thin, 'mixer', 'oven', 'spare') });
    await frame();
    expect(uses()).toEqual([{ nodes: 3, colours: [[1, 0, 0]] }]);

    const places = () => stage.last().bodies.map(({ at }) => at.toArray());
    await waitFor(async () => {
      const before = places();
      await frame();
      expect(places()).toEqual(before);
    });
    const before = places();
    await stage.page.set({ settings: { tile: { thickness: 9 } } });
    await frame();
    expect(stage.last().thickness).toBe(9);
    expect(places()).toEqual(before);

    await stage.page.set({ nodes: data.nodes });
    await frame();
    expect(uses()).toEqual([]);
    expect(drawn()).toEqual([]);
  });
});

it('gives tiles and meshes the colour of the node where they ask for it', async () => {
  const { nodes, links } = bakery();
  const flag = svgShape(
    '<svg><path fill="red" d="M0 0H9V9Z"/><path fill="currentColor" d="M0 0V9H9Z"/></svg>',
  );
  const thin = 'rgba(0, 0, 255, 0.5)';
  const mesh = handMesh();
  const forms: Record<string, Partial<GraphNode>> = {
    mixer: { shape: flag, color: thin },
    oven: { shape: flag },
    cooler: { shape: handShape('red'), color: thin },
    slicer: { shape3D: mesh, color: thin },
    packer: { shape3D: { ...mesh, color: 'red' }, color: thin },
    spare: { shape3D: handParts('red', 'no colour'), color: thin },
  };
  const stage = await enter({
    nodes: nodes.map((node) => ({ ...node, ...forms[node.id] })),
    links,
  });
  // One tile, whatever the colours of its nodes.
  const uses = [...stage.picture().solids.at(-1)!.values()];
  expect(uses).toHaveLength(5);
  const [front, back] = uses.find(
    ({ colours }) =>
      colours.length === 2 && colours[0]![0] === 1 && colours[1]![0] !== 0,
  )!.colours;
  expect(front).toEqual([1, 0, 0]);
  back!.forEach((part, i) =>
    expect(part).toBeCloseTo([138, 136, 131][i]! / 255),
  );
  const own = (id: string) => {
    const index = [...stage.input().view.shownNodes].indexOf(id);
    return stage.last().bodies[index]!.own;
  };
  // Opaque on a tile, and mixed with the ground, black here, on a mesh.
  expect(own('mixer')).toEqual([0, 0, 1]);
  expect(own('slicer')![2]).toBeCloseTo(0.5);
  expect(['oven', 'cooler', 'packer', 'spare'].map(own)).toEqual([
    ...[null, null, null, null],
  ]);
});

it('draws meshes in their own colour and tells once of those it cannot use', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { nodes, links } = bakery();
  const faulty = { ...handMesh(), triangles: [0, 1, 9] };
  const forms: Record<string, Partial<GraphNode>> = {
    mixer: { shape3D: { ...handMesh(), color: 'rgba(255, 0, 0, 0.5)' } },
    oven: { shape3D: { ...handMesh(), color: 'rgba(255, 0, 0, 0.5)' } },
    cooler: { shape3D: faulty, shape: 'square' },
    slicer: { shape3D: { ...handParts(), triangles: [0, 1, 2] } as never },
  };
  const stage = await enter({
    nodes: nodes.map((node) => ({
      ...node,
      color: '#0000ff',
      pattern: 'dot' as const,
      ...forms[node.id],
    })),
    links,
  });
  const [use, ...more] = [...stage.picture().solids.at(-1)!];
  expect(more).toEqual([]);
  expect(use![1].nodes).toBe(2);
  // Mixed with the ground, which is black here, as on a sphere.
  use![1].colours[0]!.forEach((part, i) =>
    expect(part).toBeCloseTo([0.5, 0, 0][i]!),
  );
  const bodyOf = (id: string) => {
    const index = [...stage.input().view.shownNodes].indexOf(id);
    const { solid, square, mark } = stage.last().bodies[index]!;
    return [solid === null ? null : solid.kind, square, mark];
  };
  expect(bodyOf('mixer')).toEqual(['mesh', false, null]);
  expect(bodyOf('cooler')).toEqual([null, true, 'dot']);
  expect(bodyOf('slicer')).toEqual([null, false, 'dot']);

  const told = () => warn.mock.calls.flat();
  const message =
    'sirdar-force-graph: 2 nodes have a shape3D that cannot be used';
  expect(told()).toEqual([message]);
  fireEvent.click(viewButton('3D view'));
  await stage.to3D();
  expect(told()).toEqual([message]);
});
