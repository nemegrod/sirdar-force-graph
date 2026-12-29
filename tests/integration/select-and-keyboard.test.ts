import { afterEach, describe, expect, it } from 'vitest';
import { keyCommand } from '../../src/core/stage/keyboard.js';
import {
  camera,
  closeAll,
  doubleClick,
  key,
  marked,
  mouse,
  names,
  nameOf,
  node,
  nodes,
  numbers,
  open,
  pause,
  press,
  settle,
  settled,
  svg,
  tooltip,
  tooltipLines,
  transform,
  wheel,
} from '../helpers/page.js';
import { STAGE_SIZE } from '../helpers/setup.js';

afterEach(closeAll);

const selected = () => marked('is-selected');
const focused = () => document.activeElement as SVGGElement;

/** Where a node is on the stage. */
function onStage(element: Element) {
  const { x, y, k } = camera();
  const [nx, ny] = numbers(element.getAttribute('transform')!);
  return { x: x + k * nx!, y: y + k * ny! };
}

/** Focus reaches the graph as by Tab, which jsdom does not carry out. */
async function tabIntoGraph() {
  await key('Tab');
  svg().focus();
  await settle();
  expect(focused().matches('g.sfg-node')).toBe(true);
}

/** Focus as a press on the background gives it. */
async function pressBackground() {
  mouse('mousedown', svg());
  svg().focus();
  mouse('mouseup', svg());
  await pause();
}

describe('selecting with the pointer', () => {
  it('rings a clicked node and clears it for a click on the background', async () => {
    await open();
    expect(selected()).toEqual([]);

    await press(node('Mixer'));
    expect(selected()).toEqual(['Mixer']);
    expect(node('Mixer').querySelector('.sfg-ring-selected')).not.toBeNull();

    await press(node('Oven'));
    expect(selected()).toEqual(['Oven']);

    await press(svg());
    expect(selected()).toEqual([]);
    expect(document.querySelector('.sfg-ring-selected')).toBeNull();
  });

  it('takes a move below 4 px as a click and 4 px as none', async () => {
    await open();

    await press(node('Mixer'), 3);
    expect(selected()).toEqual(['Mixer']);

    // Neither a node nor the background: the selection stays.
    await press(node('Oven'), 4);
    expect(selected()).toEqual(['Mixer']);
    await press(svg(), 4);
    expect(selected()).toEqual(['Mixer']);

    await press(svg(), 3);
    expect(selected()).toEqual([]);
  });

  it('leaves a double-clicked node selected, without a zoom', async () => {
    await open();
    const before = transform();

    await doubleClick('Mixer');
    await pause(400);

    expect(selected()).toEqual(['Mixer']);
    expect(transform()).toBe(before);
  });

  it('leaves focus on the graph after a press on the background', async () => {
    await open();
    const before = transform();

    await pressBackground();

    expect(focused()).toBe(svg());
    expect(transform()).toBe(before);

    // The next arrow key goes to the entry node.
    await key('ArrowRight');
    expect(focused().matches('g.sfg-node')).toBe(true);
  });
});

describe('the keyboard', () => {
  it('has one tab stop, entered on the node nearest the middle', async () => {
    await open();
    expect(svg().getAttribute('tabindex')).toBe('0');
    expect(nodes().every((n) => n.getAttribute('tabindex') === '-1')).toBe(
      true,
    );
    const distance = (element: Element) => {
      const { x, y } = onStage(element);
      return Math.hypot(x - STAGE_SIZE.width / 2, y - STAGE_SIZE.height / 2);
    };
    const middle = [...nodes()].sort((a, b) => distance(a) - distance(b))[0];

    await tabIntoGraph();
    expect(focused()).toBe(middle);
    expect(focused().querySelector('.sfg-ring-keyboard')).not.toBeNull();

    focused().blur();
    expect(document.querySelector('.sfg-ring-keyboard')).toBeNull();
    await tabIntoGraph();
    expect(focused()).toBe(middle);
  });

  it('moves to the nearest node in the direction of each arrow', async () => {
    await open();
    await tabIntoGraph();
    const steps = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    } as const;

    for (const [name, [sx, sy]] of Object.entries(steps)) {
      /** More along than across, and the least `along + 2 * across`. */
      const nearest = (from: Element) => {
        const at = onStage(from);
        return nodes()
          .map((element) => {
            const to = onStage(element);
            const along = (to.x - at.x) * sx + (to.y - at.y) * sy;
            const across = Math.abs((to.x - at.x) * sy - (to.y - at.y) * sx);
            return { element, along, across };
          })
          .filter((c) => c.along > 0 && c.along >= c.across)
          .sort((a, b) => a.along + 2 * a.across - b.along - 2 * b.across)[0]
          ?.element;
      };
      const start = nodes().find((element) => nearest(element) !== undefined)!;
      start.focus();
      const expected = nearest(start)!;

      expect(await key(name)).toBe(false);

      expect(focused()).toBe(expected);
    }
    expect(selected()).toEqual([]);
  });

  it('selects, pans, zooms, fits and clears', async () => {
    await open();
    const fitted = camera();
    await tabIntoGraph();
    const entry = focused();

    expect(await key('Enter')).toBe(false);
    expect(selected()).toEqual([nameOf(entry)]);

    for (const [name, dx, dy] of [
      ['ArrowRight', -80, 0],
      ['ArrowLeft', 80, 0],
      ['ArrowDown', 0, -80],
      ['ArrowUp', 0, 80],
    ] as const) {
      const before = camera();
      expect(await key(name, { shiftKey: true })).toBe(false);
      expect(camera().x - before.x).toBeCloseTo(dx);
      expect(camera().y - before.y).toBeCloseTo(dy);
      expect(focused()).toBe(entry);
    }

    const before = camera();
    expect(await key('+')).toBe(false);
    expect(camera().k).toBeCloseTo(before.k * 1.25);
    expect(await key('-')).toBe(false);
    expect(camera().k).toBeCloseTo(before.k);
    await key('+');
    expect(await key('0')).toBe(false);
    expect(camera().k).toBeCloseTo(fitted.k);
    expect(camera().x).toBeCloseTo(fitted.x);
    expect(camera().y).toBeCloseTo(fitted.y);

    // A key with Ctrl is the browser's.
    expect(await key('+', { ctrlKey: true })).toBe(true);
    expect(camera().k).toBeCloseTo(fitted.k);

    expect(await key('Escape')).toBe(false);
    expect(selected()).toEqual([]);
    expect(focused()).toBe(entry);
  });

  it('pans until a node that gets focus is 48 px inside the stage', async () => {
    await open();
    await tabIntoGraph();
    for (let i = 0; i < 20; i += 1) await key('ArrowRight', { shiftKey: true });
    expect(onStage(focused()).x).toBeLessThan(0);

    await key('ArrowRight');

    const { x, y } = onStage(focused());
    expect(x).toBeGreaterThanOrEqual(48 - 1e-6);
    expect(x).toBeLessThanOrEqual(STAGE_SIZE.width - 48 + 1e-6);
    expect(y).toBeGreaterThanOrEqual(48 - 1e-6);
    expect(y).toBeLessThanOrEqual(STAGE_SIZE.height - 48 + 1e-6);
  });

  it('leaves focus and camera alone when the window is left and returned to', async () => {
    await open();
    const leaveAndReturn = (element: Element) => {
      // The window takes focus away and gives it back: no `blur()`.
      element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    };
    await tabIntoGraph();
    await key('Enter');
    const ring = selected();
    await pressBackground();
    for (let i = 0; i < 20; i += 1) await key('ArrowRight', { shiftKey: true });
    const panned = transform();

    leaveAndReturn(svg());

    expect(focused()).toBe(svg());
    expect(transform()).toBe(panned);
    expect(selected()).toEqual(ring);

    // The same with a node focused.
    await key('ArrowRight');
    const at = focused();
    expect(at.matches('g.sfg-node')).toBe(true);
    for (let i = 0; i < 20; i += 1) await key('ArrowRight', { shiftKey: true });
    const moved = transform();
    leaveAndReturn(at);
    expect(focused()).toBe(at);
    expect(transform()).toBe(moved);
    expect(at.querySelector('.sfg-ring-keyboard')).not.toBeNull();
  });
});

describe('what the application leaves out', () => {
  it('is left to the browser, by key and by double-click', async () => {
    const { graph } = await open({ menu: ['focus', 'collapse'] });
    node('Mixer').focus();
    for (const name of ['e', 'h', 'Delete', 'ContextMenu']) {
      expect(await key(name), name).toBe(true);
    }
    await doubleClick('Mixer');
    expect(graph.state()).toMatchObject({
      hidden: 0,
      removed: 0,
      notice: null,
    });
    const description = document.getElementById(
      svg().getAttribute('aria-describedby')!,
    )!.textContent!;
    expect(description).toContain('F focuses');
    expect(description).not.toMatch(/adds its neighbours|Delete|[Mm]enu/);

    node('Mixer').focus();
    expect(await key('f')).toBe(false);
    expect(graph.state().focus?.node.id).toBe('mixer');
  });
});

describe('the actions on a node by key', () => {
  it('collapse, hide and remove, and give focus to another node', async () => {
    const { graph } = await open();
    node('Bakery').focus();
    await key('c');
    await settled();
    expect(names()).not.toContain('trolley');
    expect(names()).toContain('Bakery');

    await key('h');
    await settled();
    expect(names()).not.toContain('Bakery');
    expect(focused().matches('g.sfg-node')).toBe(true);
    node('Spare part').focus();
    await key('Delete');
    expect(graph.state()).toMatchObject({ hidden: 3, removed: 1 });
  });
});

describe('names, tooltip and labels', () => {
  it('shows a name on hover, and none while a button is down', async () => {
    await open();
    for (const [name, lines] of [
      ['Packer', ['Packer', '4 links']],
      ['trolley', ['trolley', '1 link']],
      ['Spare part', ['Spare part', 'No links']],
    ] as const) {
      mouse('mouseover', node(name), 300, 200);
      expect(tooltipLines()).toEqual(lines);
      expect(marked('is-hovered')).toEqual([name]);
    }
    expect(tooltip()!.getAttribute('role')).toBe('tooltip');

    mouse('mousemove', node('Spare part'), 300, 200, { buttons: 1 });
    expect(tooltip()).toBeNull();

    const links = [...document.querySelectorAll('path.sfg-link-hit')];
    const said = links.map((link) => {
      mouse('mouseover', link);
      return tooltip()!.textContent;
    });
    expect(said).toContain('feeds');
    expect(said).toContain('stands in');

    mouse('mouseout', links.at(-1)!, 1, 1, { relatedTarget: svg() });
    expect(tooltip()).toBeNull();
  });

  it('says what the application says, asked once for each thing', async () => {
    const asked: string[] = [];
    await open({
      nodeTooltip: (given, { links, pinned }) => {
        asked.push(given.id);
        return given.id === 'oven' ? null : `${given.id} ${links} ${pinned}`;
      },
      linkTooltip: (link, { source, target }) => {
        const line = document.createElement('b');
        line.textContent = `${source.label} ${link.label} ${target.label}`;
        return line;
      },
    });
    mouse('mouseover', node('Mixer'));
    mouse('mousemove', node('Mixer'), 120, 110);
    expect(tooltip()!.textContent).toBe('mixer 5 false');
    mouse('mouseover', node('Oven'));
    expect(tooltip()).toBeNull();
    expect(asked).toEqual(['mixer', 'oven']);

    mouse('mouseover', document.querySelector('path.sfg-link-hit')!);
    expect(tooltip()!.innerHTML).toBe('<b>Mixer feeds Oven</b>');
  });

  it('names the ends of a link without a name, and carries markup as text', async () => {
    const label = '<img src=x onerror=alert(1)>';
    await open({
      nodes: [{ id: 'a', label, description: '<b>T</b>' }, { id: 'b' }],
      links: [{ source: 'a', target: 'b' }],
    });
    expect(nodes()[0]!.getAttribute('aria-label')).toBe(`${label}, <b>T</b>`);
    mouse('mouseover', nodes()[0]!);
    expect(tooltipLines()).toEqual([label, '1 link']);
    mouse('mouseover', document.querySelector('path.sfg-link-hit')!);
    expect(tooltip()!.textContent).toContain(label);
    expect(document.querySelector('img, b')).toBeNull();
  });
});

describe('a name that always shows, below 60 % zoom', () => {
  const near = () =>
    document.querySelectorAll('text.sfg-link-label.is-near').length;
  const lone = {
    nodes: [{ id: 'kind', label: 'Kind' }],
    links: [
      { source: 'kind', target: 'kind', label: 'self', labelAlways: true },
    ],
  };

  it('shows near a marked node only, and goes with a press elsewhere', async () => {
    const { graph } = await open(lone);
    wheel(100_000);
    expect(svg().classList.contains('is-far')).toBe(true);
    expect(near()).toBe(0);
    mouse('mouseover', node('Kind'));
    expect(near()).toBe(1);
    mouse('mouseout', node('Kind'), 1, 1, { relatedTarget: svg() });
    expect(near()).toBe(0);

    await key('Shift');
    node('Kind').focus();
    expect(near()).toBe(1);
    mouse('pointerdown', document.body);
    expect(near()).toBe(0);

    // Nor does it come back with a removed node that had the focus.
    await key('Shift');
    node('Kind').focus();
    await key('Delete');
    expect(near()).toBe(0);
    graph.bringAllBack();
    await settled();
    expect(node('Kind')).toBeDefined();
    expect(near()).toBe(0);
  });
});

describe('the wheel over the graph', () => {
  it('never zooms the page, also at a zoom limit and with Ctrl', async () => {
    const { element, graph } = await open();
    expect(wheel(-100)).toBe(false);

    for (const [deltaY, limit] of [
      [-100_000, 4],
      [100_000, 0.2],
    ] as const) {
      wheel(deltaY);
      expect(camera().k).toBe(limit);
      // Past the wheel gesture, so that `d3-zoom` starts none at the limit.
      await pause(200);
      expect(wheel(deltaY)).toBe(false);
      expect(wheel(deltaY, { ctrlKey: true })).toBe(false);
      expect(camera().k).toBe(limit);
      expect(graph.state().zoom).toEqual({
        atMin: limit === 0.2,
        atMax: limit === 4,
      });
    }

    const stage = svg();
    graph.destroy();
    element.append(stage);
    expect(
      stage.dispatchEvent(new WheelEvent('wheel', { cancelable: true })),
    ).toBe(true);
  });
});

describe('the one key map of both graphs', () => {
  const press = (name: string, shiftKey = false) => ({
    key: name,
    shiftKey,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
  });

  it('names one command for each key, with no mode', () => {
    for (const [keys, kind] of [
      [['Enter'], 'select'],
      [['m', 'M'], 'pickUp'],
      [['r', 'R'], 'unpin'],
      [['Escape'], 'escape'],
      [['ContextMenu'], 'menu'],
    ] as const) {
      for (const name of keys) {
        expect(keyCommand(press(name))?.kind, name).toBe(kind);
      }
    }
    expect(keyCommand(press('ArrowUp'))).toEqual({
      kind: 'move',
      direction: 'up',
    });
    expect(keyCommand(press('F10', true))).toEqual({ kind: 'menu' });
    expect(keyCommand({ ...press('m'), ctrlKey: true })).toBeNull();
  });
});
