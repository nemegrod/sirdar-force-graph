import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createForceGraph } from '../../src/core/index.js';
import type { GraphOptions, LayoutKind } from '../../src/core/index.js';
import {
  graphOf,
  largeGraph,
  linksOf,
  smallGraph,
  type GraphData,
} from '../helpers/graphs.js';
import {
  observedElements,
  reportStageSize,
  setReducedMotion,
  STAGE_SIZE,
} from '../helpers/setup.js';

let ends: (() => void)[] = [];

function open(options: GraphOptions) {
  const element = document.createElement('div');
  document.body.append(element);
  const graph = createForceGraph(element, options);
  ends.push(() => {
    graph.destroy();
    element.remove();
  });
  return { element, graph };
}

const all = <T extends Element = SVGElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];

/** Waits until the graph is drawn. */
const drawn = () =>
  vi.waitFor(() => expect(all('g.sfg-node').length).toBeGreaterThan(0), {
    timeout: 15000,
  });

/** Where the layout has put the nodes and links. */
const places = () => [
  ...all('g.sfg-node').map((node) => node.getAttribute('transform')),
  ...all('path.sfg-link').map((link) => link.getAttribute('d')),
];

const numbers = (text: string) => text.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);

function camera() {
  const transform = document
    .querySelector('g.sfg-view')!
    .getAttribute('transform')!;
  const [x, y, k] = numbers(transform) as [number, number, number];
  return { x, y, k };
}

const node = (id: string) =>
  document.querySelector<SVGGElement>(`g.sfg-node[data-node="${id}"]`)!;
const shape = (id: string) =>
  node(id).querySelector<SVGElement>('.sfg-node-shape')!;
const svg = () => document.querySelector<SVGSVGElement>('svg.sfg-svg')!;

const consoleError = vi.fn<typeof console.error>();
const consoleWarn = vi.fn<typeof console.warn>();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(consoleError);
  vi.spyOn(console, 'warn').mockImplementation(consoleWarn);
});

afterEach(() => {
  for (const end of ends) end();
  ends = [];
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockReset();
  consoleWarn.mockReset();
  vi.restoreAllMocks();
});

describe.each<[string, GraphData]>([
  ['a small graph', smallGraph()],
  ['a larger graph', largeGraph(120, 300)],
])('the first drawing of %s', (_, data) => {
  it('has one element per node and link, at finite places', async () => {
    const graph = graphOf(data);
    open(data);
    await drawn();

    const nodes = all('g.sfg-node');
    expect(nodes.map((each) => each.getAttribute('data-node'))).toEqual([
      ...graph.nodes.keys(),
    ]);
    for (const { id, label, square } of graph.nodes.values()) {
      expect(shape(id).tagName).toBe(square ? 'rect' : 'circle');
      const points = [...label];
      expect(node(id).querySelector('text.sfg-node-label')!.textContent).toBe(
        points.length > 24 ? `${points.slice(0, 24).join('')}…` : label,
      );
    }

    // Links keep the order given: a loop, a curve or a straight line each.
    const paths = all('path.sfg-link');
    expect(paths).toHaveLength(graph.links.length);
    paths.forEach((path, index) => {
      const { source, target, bend } = graph.links[index]!;
      const form = source === target ? 'C' : bend.count > 1 ? 'Q' : 'L';
      expect(path.getAttribute('d')).toContain(form);
      const marker = path.getAttribute('marker-end')!.slice(5, -1);
      expect(document.getElementById(marker)?.tagName).toBe('marker');
    });

    for (const each of nodes) {
      expect(each.getAttribute('transform')).toMatch(
        /^translate\(-?[\d.e-]+,-?[\d.e-]+\)$/,
      );
    }
    expect(svg().outerHTML).not.toMatch(/NaN|Infinity|undefined/);
    expect(camera().k).toBeGreaterThanOrEqual(0.2);
    expect(consoleWarn).not.toHaveBeenCalled();
  }, 30000);

  it('gives the same places for the same data', async () => {
    const { graph } = open(data);
    await drawn();
    const first = places();
    const view = camera();
    // With reduced motion the graph is drawn settled: nothing moves after.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(places()).toEqual(first);
    graph.destroy();

    open(data);
    await drawn();

    expect(places()).toEqual(first);
    expect(camera()).toEqual(view);
  }, 30000);
});

describe('the look', () => {
  it('is the fixed one where the application gives none', async () => {
    open({ nodes: [{ id: 'a' }, { id: 'b' }], links: linksOf('a>b:named') });
    await drawn();

    for (const id of ['a', 'b']) {
      expect(shape(id).tagName).toBe('circle');
      expect(shape(id).getAttribute('r')).toBe('8');
      expect(shape(id).style.fill).toBe('');
      expect(node(id).querySelector('.sfg-node-hatch, .sfg-node-dot')).toBe(
        null,
      );
    }
    const [path] = all('path.sfg-link');
    expect(path!.style.stroke).toBe('');
    expect(path!.style.strokeWidth).toBe('');
    expect(path!.style.strokeDasharray).toBe('');
    expect(all('marker path.sfg-arrow')).toHaveLength(1);
    // The switch for link names is off.
    expect(all('text.sfg-link-label')).toEqual([]);
  });

  it('of nodes follows each attribute', async () => {
    open(smallGraph());
    await drawn();

    expect(shape('hub').getAttribute('r')).toBe('14');
    expect(shape('hub').style.fill).toBe('rgb(62, 111, 163)');
    expect(Number(shape('base').getAttribute('width'))).toBeCloseTo(
      9 * Math.sqrt(Math.PI),
    );
    expect(node('leaf2').querySelector('.sfg-node-dot')).not.toBeNull();
    const hatch = node('chain3').querySelector<SVGElement>('.sfg-node-hatch')!;
    // Colour and hatch are dimmed as one: the rule takes the node's children.
    expect(hatch.parentElement).toBe(shape('chain3').parentElement);
    expect(hatch.parentElement!.parentElement).toBe(node('chain3'));
    const pattern = hatch.style.fill.match(/#([\w-]+)/)![1]!;
    expect(document.getElementById(pattern)?.tagName).toBe('pattern');
    // A small node takes the pointer at 10 px from its middle.
    const hit = (id: string) => node(id).querySelector('.sfg-node-hit');
    expect(hit('spare')!.getAttribute('r')).toBe('10');
    expect(hit('hub')).toBeNull();
    // The label stands 3 px below the node.
    const label = node('hub').querySelector('text.sfg-node-label')!;
    expect(label.getAttribute('y')).toBe('17');
  });

  it('of links follows each attribute', async () => {
    const data = smallGraph();
    const graph = graphOf(data);
    open(data);
    await drawn();

    const index = graph.links.findIndex(({ dashed }) => dashed);
    const path = all('path.sfg-link')[index]!;
    expect(path.style.strokeDasharray).toBe('6 4');
    expect(path.style.strokeWidth).toBe('1.5px');
    expect(path.style.stroke).toBe('rgb(107, 106, 102)');
    const hits = all('path.sfg-link-hit').map((hit) => hit.style.strokeWidth);
    expect(hits[index]).toBe('8px');
    expect(hits[0]).toBe('10px');
    const marker = path.getAttribute('marker-end')!.slice(5, -1);
    const head = document.getElementById(marker)!;
    // The tip of the open head stands at the end of the path.
    expect(head.getAttribute('refX')).toBe('7');
    const stroke = head.querySelector<SVGElement>('path.sfg-arrow-open')!;
    expect(stroke.getAttribute('d')).toContain('L7,4');
    expect(stroke.style.stroke).toBe('rgb(107, 106, 102)');
    // One marker for each head and colour in use.
    expect(all('marker')).toHaveLength(2);

    const names = all('text.sfg-link-label');
    expect(names.map((name) => name.textContent)).toEqual([
      'a name that is much too …',
    ]);
    expect([...names[0]!.classList]).toEqual(
      expect.arrayContaining(['is-always', 'is-italic']),
    );
  });

  it('of a wide link keeps the pointer clear of its line', async () => {
    open({
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: [{ source: 'a', target: 'b', width: 12 }],
    });
    await drawn();
    expect(all('path.sfg-link-hit')[0]!.style.strokeWidth).toBe('16px');
  });

  it('has links that end on the outline of the target', async () => {
    const data = smallGraph();
    const graph = graphOf(data);
    open(data);
    await drawn();

    all('path.sfg-link').forEach((path, index) => {
      const { source, target } = graph.links[index]!;
      if (source === target) return;
      const [x = 0, y = 0] = numbers(path.getAttribute('d')!).slice(-2);
      const [nx = 0, ny = 0] = numbers(node(target).getAttribute('transform')!);
      const { square, radius } = graph.nodes.get(target)!;
      const distance = square
        ? Math.max(Math.abs(x - nx), Math.abs(y - ny))
        : Math.hypot(x - nx, y - ny);
      expect(distance, `${source} to ${target}`).toBeCloseTo(radius);
    });
  });

  it('has parallel links and loops with paths of their own', async () => {
    const data = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: linksOf('a>b', 'b>a', 'a>b', 'a>a', 'a>a', 'a>a'),
    };
    open(data);
    await drawn();
    const paths = all('path.sfg-link').map((path) => path.getAttribute('d'));
    expect(new Set(paths).size).toBe(6);
  });

  it('is named for assistive technology', async () => {
    open({
      nodes: [
        { id: 'a', label: 'One', description: 'a tool', caption: 'Tool' },
        { id: 'b', label: 'Two', caption: 'Tool' },
        { id: 'c', label: 'Three', description: '', caption: 'Tool' },
        { id: 'd' },
      ],
      links: [],
      settings: { texts: { graphName: 'Tools' } },
    });
    await drawn();

    expect(
      all('g.sfg-node').map((each) => each.getAttribute('aria-label')),
    ).toEqual(['One, a tool', 'Two, Tool', 'Three', 'd']);
    expect(svg().getAttribute('role')).toBe('application');
    expect(svg().getAttribute('aria-label')).toBe('Tools');
    const keys = document.getElementById(
      svg().getAttribute('aria-describedby')!,
    );
    expect(keys!.textContent).toContain('F focuses on it');
  });

  it('shows markup in labels as text', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    open({
      nodes: [{ id: '<b>', label: markup }, { id: '"]{}\\' }],
      links: [
        { source: '<b>', target: '"]{}\\', label: '<i>x</i>', color: '<s>' },
      ],
      settings: { labels: { links: true, maxLength: 99 } },
    });
    await drawn();

    expect(all('text').map((text) => text.textContent)).toEqual([
      '<i>x</i>',
      markup,
      '"]{}\\',
    ]);
    expect(document.querySelector('img, b, i, s, [onerror]')).toBeNull();
  });
});

describe('the stage', () => {
  it('keeps the middle point in the middle for a new size', async () => {
    open(smallGraph());
    await drawn();
    const before = camera();
    const middle = {
      x: (STAGE_SIZE.width / 2 - before.x) / before.k,
      y: (STAGE_SIZE.height / 2 - before.y) / before.k,
    };
    const placed = places();

    reportStageSize({ width: 600, height: 900 });

    const after = camera();
    expect(after.k).toBe(before.k);
    expect(after.x + after.k * middle.x).toBeCloseTo(300);
    expect(after.y + after.k * middle.y).toBeCloseTo(450);
    expect(places()).toEqual(placed);
  });

  it('draws nothing until it has a size', async () => {
    reportStageSize({ width: 800, height: 0 });
    open(smallGraph());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(all('g.sfg-node')).toEqual([]);

    reportStageSize(STAGE_SIZE);
    await drawn();
  });

  it('draws and moves the graph when motion is not reduced', async () => {
    setReducedMotion(false);
    open(smallGraph());
    await drawn();
    const first = places();

    await vi.waitFor(() => expect(places()).not.toEqual(first));
    expect(places().join()).not.toMatch(/NaN|Infinity/);
  });

  it('stops observing and moving when it is destroyed', async () => {
    setReducedMotion(false);
    const { element, graph } = open(smallGraph());
    await drawn();
    const drawing = svg();
    const [first] = all('g.sfg-node');
    graph.destroy();
    const stopped = first!.getAttribute('transform');
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(first!.getAttribute('transform')).toBe(stopped);
    expect(observedElements()).toEqual([]);
    expect(drawing.childElementCount).toBe(0);
    expect(element.childNodes).toHaveLength(0);
  });

  it('is fitted between the insets, at most at the largest fit', async () => {
    const insets = { top: 100, right: 300, bottom: 50, left: 20 };
    open({ nodes: [{ id: 'a' }], links: [], settings: { insets } });
    await drawn();

    const { x, y, k } = camera();
    const [nx = 0, ny = 0] = numbers(node('a').getAttribute('transform')!);
    expect(k).toBe(1.5);
    // The middle of what is left of 1000 by 700 with the margins.
    expect(x + k * nx).toBeCloseTo((20 + 24 + (1000 - 300 - 24)) / 2);
    expect(y + k * ny).toBeCloseTo((100 + 12 + (700 - 50 - 24)) / 2);
  });

  it('pans with a drag and zooms with the wheel, within the settings', async () => {
    open({ ...smallGraph(), settings: { zoom: { min: 0.5, max: 2 } } });
    await drawn();
    const before = camera();
    /** `view` is set afterwards: jsdom's constructor rejects Vitest's `window`. */
    const mouse = (
      target: EventTarget,
      type: string,
      clientX: number,
      clientY: number,
    ) => {
      const at = { bubbles: true, cancelable: true, clientX, clientY };
      const event = new MouseEvent(type, at);
      Object.defineProperty(event, 'view', { value: window });
      target.dispatchEvent(event);
    };
    mouse(svg(), 'mousedown', 10, 10);
    mouse(window, 'mousemove', 60, 40);
    mouse(window, 'mouseup', 60, 40);
    const panned = camera();
    expect(panned.k).toBe(before.k);
    expect(panned.x - before.x).toBeCloseTo(50);
    expect(panned.y - before.y).toBeCloseTo(30);

    const turn = (deltaY: number) =>
      svg().dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY }),
      );
    turn(100_000);
    expect(camera().k).toBe(0.5);
    // Below 60 % only the text of marked nodes is left.
    expect(svg().classList.contains('is-labels-hidden')).toBe(true);
    turn(-100_000);
    expect(camera().k).toBe(2);
    expect(svg().classList.contains('is-labels-hidden')).toBe(false);
  });
});

describe('every layout', () => {
  it.each<LayoutKind>(['force', 'layered', 'radial', 'grouped'])(
    'arranges the graph at finite places of its own: %s',
    async (kind) => {
      open({ ...smallGraph(), settings: { layout: { kind } } });
      await drawn();
      expect(svg().outerHTML).not.toMatch(/NaN|Infinity|undefined/);

      const at = (id: string) =>
        numbers(node(id).getAttribute('transform')!) as [number, number];
      if (kind === 'layered') {
        // The end of the chain stands below its beginning.
        expect(at('chain3')[1]).toBeGreaterThan(at('chain2')[1] + 40);
      } else if (kind === 'radial') {
        expect(Math.hypot(...at('spare'))).toBeGreaterThan(
          Math.hypot(...at('hub')),
        );
      } else if (kind === 'grouped') {
        const between = (a: string, b: string) => {
          const [[ax, ay], [bx, by]] = [at(a), at(b)];
          return Math.hypot(ax - bx, ay - by);
        };
        expect(between('leaf1', 'leaf2')).toBeLessThan(
          between('leaf1', 'chain1'),
        );
      }
    },
  );
});
