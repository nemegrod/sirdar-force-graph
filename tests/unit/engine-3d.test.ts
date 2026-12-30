// @vitest-environment jsdom
/** The force layout in three dimensions, reduced to numbers. */
import { describe, expect, it } from 'vitest';
import { Engine3D } from '../../src/3d/engine-3d.js';
import type { Drawing, DrawnLine } from '../../src/core/data/forms.js';
import { DEFAULT_SETTINGS } from '../../src/core/settings.js';
import {
  bakery,
  graphOf,
  handMesh,
  handShape,
  withSizes,
} from '../helpers/graphs.js';

const graph = graphOf(withSizes(bakery()));
const LINE_ROOM = DEFAULT_SETTINGS.spacing.minLinkLength;
const ids = [...graph.nodes.keys()];

/** A flat start: a grid in the plane of the 2D graph. */
const places = new Map(
  ids.map((id, i) => [id, { x: (i % 4) * 60, y: Math.floor(i / 4) * 60 }]),
);

function engine() {
  return new Engine3D(graph, places, { tick: () => {}, settled: () => {} });
}

function settle(
  layout: Engine3D,
  { linkDistance = 80, repulsion = 200, alpha = 1 } = {},
) {
  layout.arrange({
    nodes: new Set(ids),
    links: graph.links,
    linkDistance,
    repulsion,
    settings: DEFAULT_SETTINGS,
  });
  layout.heat(alpha, false);
  return ids.map((id) => {
    const { x, y, z, body } = layout.node(id);
    return { x, y, z, body };
  });
}

const extent = (values: number[]) => Math.max(...values) - Math.min(...values);
const spread = (nodes: ReturnType<typeof settle>) =>
  extent(nodes.map(({ x }) => x)) +
  extent(nodes.map(({ y }) => y)) +
  extent(nodes.map(({ z }) => z));

describe('the start', () => {
  it('is the 2D places seen from the front, almost flat', () => {
    const layout = engine();

    ids.forEach((id) => {
      const { x, y, z } = layout.node(id);
      expect(x).toBe(places.get(id)!.x);
      expect(y).toBeCloseTo(-places.get(id)!.y);
      expect(Math.abs(z)).toBeLessThanOrEqual(20);
    });
  });
});

describe('the settled layout', () => {
  it('has extent in all three directions and no overlap', () => {
    const nodes = settle(engine());

    for (const axis of ['x', 'y', 'z'] as const) {
      expect(extent(nodes.map((node) => node[axis])), axis).toBeGreaterThan(60);
    }
    nodes.forEach((a, i) => {
      nodes.slice(i + 1).forEach((b) => {
        const apart = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        expect(apart).toBeGreaterThanOrEqual(a.body + b.body);
      });
    });
  });

  it('is the same for the same input', () => {
    expect(settle(engine())).toEqual(settle(engine()));
  });

  it.each([
    ['link distance', { linkDistance: 200 }],
    ['repulsion', { repulsion: 800 }],
  ])('changes with the %s', (_, change) => {
    const layout = engine();
    const before = settle(layout);

    const after = settle(layout, { ...change, alpha: 0.3 });

    expect(spread(after)).toBeGreaterThan(spread(before));
  });
});

describe('newcomers', () => {
  const id = (label: string) =>
    [...graph.nodes.values()].find((node) => node.label === label)!.id;
  const without = (...labels: string[]) => {
    const left = new Set(labels.map(id));
    return new Set(ids.filter((one) => !left.has(one)));
  };

  type Anchoring = Exclude<
    Parameters<Engine3D['arrange']>[0]['anchoring'],
    undefined
  >;
  const arrange = (
    layout: Engine3D,
    nodes: ReadonlySet<(typeof ids)[number]>,
    anchoring: Anchoring,
  ) =>
    layout.arrange({
      nodes,
      links: graph.links.filter(
        ({ source, target }) => nodes.has(source) && nodes.has(target),
      ),
      linkDistance: 80,
      repulsion: 200,
      settings: DEFAULT_SETTINGS,
      anchoring,
    });
  const at = (layout: Engine3D, label: string) => {
    const { x, y, z } = layout.node(id(label));
    return { x, y, z };
  };
  const apart = (layout: Engine3D, a: string, b: string) => {
    const p = at(layout, a);
    const q = at(layout, b);
    return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
  };
  const aim = (layout: Engine3D, a: string, b: string) =>
    Math.max(
      80,
      layout.node(id(a)).radius + layout.node(id(b)).radius + LINE_ROOM,
    );
  const plain = { broughtInBy: null, selection: null };

  /**
   * The nodes without the two kinds, which would else be neighbours of most
   * nodes and decide the anchor.
   */
  const things = () => without('Machine', 'Room');

  /** A settled layout of those, but for the named ones. */
  function shown(...hidden: string[]) {
    const layout = engine();
    const gone = new Set(hidden.map(id));
    arrange(layout, new Set([...things()].filter((n) => !gone.has(n))), plain);
    layout.heat(1, false);
    return layout;
  }

  /** Shows the missing ones again. */
  function bring(layout: Engine3D, anchoring: Anchoring) {
    arrange(layout, things(), anchoring);
  }
  const beside = (layout: Engine3D, newcomer: string, anchor: string) =>
    expect(apart(layout, newcomer, anchor)).toBeCloseTo(
      aim(layout, newcomer, anchor),
    );

  it('puts a node beside the one that brought it; the others stay', () => {
    const layout = shown('trolley');
    const before = at(layout, 'Oven');

    bring(layout, plain);

    beside(layout, 'trolley', 'Bakery');
    expect(at(layout, 'Oven')).toEqual(before);
    layout.heat(0.5, false);
    expect(at(layout, 'Oven')).not.toEqual(before);
    expect(apart(layout, 'trolley', 'Bakery')).toBeLessThan(160);
  });

  it('takes the node that brought it in, in a focus', () => {
    const layout = shown('trolley');

    bring(layout, {
      broughtInBy: new Map([[id('trolley'), id('Oven')]]),
      selection: null,
    });

    beside(layout, 'trolley', 'Oven');
  });

  it('gives a tie to the selected node, else to the first of the model', () => {
    // The oven has two neighbours: the mixer, first of the model, and the cooler.
    const first = shown('Oven');
    bring(first, plain);
    beside(first, 'Oven', 'Mixer');

    const chosen = shown('Oven');
    bring(chosen, { broughtInBy: null, selection: id('Cooler') });
    beside(chosen, 'Oven', 'Cooler');
  });

  it('spreads the newcomers of one node round it', () => {
    const layout = shown('trolley', 'Mixer');

    // The bakery touches both newcomers, so it wins over the selected cooler,
    // which touches the mixer only.
    bring(layout, { broughtInBy: null, selection: id('Cooler') });

    beside(layout, 'trolley', 'Bakery');
    beside(layout, 'Mixer', 'Bakery');
    expect(apart(layout, 'trolley', 'Mixer')).toBeGreaterThan(40);
  });

  it('leaves a node without an anchor, and after a focus, where it is', () => {
    const lone = shown('Spare part');
    const start = at(lone, 'Spare part');
    bring(lone, plain);
    expect(at(lone, 'Spare part')).toEqual(start);

    const ended = shown('trolley');
    const place = at(ended, 'trolley');
    bring(ended, null);
    expect(at(ended, 'trolley')).toEqual(place);
  });
});

describe('pins and drag', () => {
  const [first, other] = [ids[0]!, ids[1]!];
  const place = { x: 300, y: -200, z: 150 };
  const at = (layout: Engine3D, id = first) => {
    const { x, y, z } = layout.node(id);
    return { x, y, z };
  };
  const pins = (entries: [string, typeof place][] = []) =>
    new Map(entries) as Parameters<Engine3D['setPins']>[0];

  it('keeps the three coordinates of a pinned node while a free one moves', () => {
    const layout = engine();
    layout.setPins(pins([[first, place]]));
    const free = at(layout, other);

    settle(layout);

    expect(at(layout)).toEqual(place);
    expect(at(layout, other)).not.toEqual(free);

    // A lost pin frees the node where it is.
    layout.setPins(pins());
    expect(at(layout)).toEqual(place);
    layout.heat(0.3, false);
    expect(at(layout)).not.toEqual(place);
  });

  it('holds a dragged node, drops it there and puts it back on a cancel', () => {
    const layout = engine();
    settle(layout);
    const before = at(layout);

    layout.beginDrag([first], false);
    layout.dragTo(place);
    expect(layout.dragged).toEqual([first]);
    expect(layout.running).toBe(false);
    layout.cancelDrag();
    expect(at(layout)).toEqual(before);
    expect(layout.dragged).toEqual([]);

    layout.beginDrag([first], false);
    layout.dragTo(place);
    expect(layout.endDrag()).toEqual(new Map([[first, place]]));
    expect(layout.endDrag()).toBeNull();
    layout.heat(1, false);
    expect(at(layout)).toEqual(place);
  });

  it('moves a group by one offset, and puts it back with its pins', () => {
    const layout = engine();
    settle(layout);
    layout.setPins(pins([[other, place]]));
    const from = at(layout);
    const to = { x: from.x + 30, y: from.y - 20, z: from.z + 10 };
    const moved = { x: place.x + 30, y: place.y - 20, z: place.z + 10 };

    layout.beginDrag([first, other], false);
    layout.dragTo({ x: 0, y: 0, z: 0 });
    layout.dragTo(to);
    layout.heat(0.3, false);
    expect(at(layout)).toEqual(to);
    const reached = at(layout, other);
    expect(reached.x).toBeCloseTo(moved.x);
    expect(reached.y).toBeCloseTo(moved.y);
    expect(reached.z).toBeCloseTo(moved.z);

    layout.cancelDrag();
    expect(at(layout)).toEqual(from);
    expect(at(layout, other)).toEqual(place);
    layout.heat(0.3, false);
    expect(at(layout)).not.toEqual(from);
    expect(at(layout, other)).toEqual(place);
  });

  it('ends a run without motion that is asked for during a drag', () => {
    const layout = engine();
    settle(layout);

    layout.beginDrag([first], true);
    expect(layout.running).toBe(true);
    layout.heat(0.3, false);

    expect(layout.running).toBe(false);
    layout.stop();
  });

  it('leaves a pinned newcomer in its place', () => {
    const layout = engine();
    const { links } = graph;
    const same = {
      linkDistance: 80,
      repulsion: 200,
      settings: DEFAULT_SETTINGS,
    };
    layout.arrange({
      nodes: new Set(ids.filter((id) => id !== first)),
      links: links.filter((e) => e.source !== first && e.target !== first),
      ...same,
    });
    layout.setPins(pins([[first, place]]));

    layout.arrange({
      nodes: new Set(ids),
      links,
      ...same,
      anchoring: { broughtInBy: null, selection: null },
    });

    expect(at(layout)).toEqual(place);
  });
});

describe('new data', () => {
  const place = { x: 300, y: -200, z: 150 };
  const { nodes, links } = withSizes(bakery());
  const more = graphOf({
    nodes: [
      ...nodes
        .filter(({ id }) => id !== 'scale')
        .map((node) => (node.id === 'oven' ? { ...node, size: 40 } : node)),
      { id: 'tray' },
      { id: 'lone' },
    ],
    links: [
      ...links.filter(({ source }) => source !== 'scale'),
      { source: 'tray', target: 'oven' },
    ],
  });
  const arrange = (layout: Engine3D) =>
    layout.arrange({
      nodes: new Set(more.nodes.keys()),
      links: more.links,
      linkDistance: 80,
      repulsion: 200,
      settings: DEFAULT_SETTINGS,
      anchoring: { broughtInBy: null, selection: null },
    });

  it('keeps places and pins, and puts what is new beside a neighbour', () => {
    const layout = engine();
    settle(layout);
    layout.setPins(new Map([['mixer', place]]));
    const { x, y, z } = layout.node('packer');

    layout.setGraph(more);
    arrange(layout);

    expect(layout.node('packer')).toMatchObject({ x, y, z });
    expect(layout.node('mixer')).toMatchObject(place);
    expect(() => layout.node('scale')).toThrow();
    const [oven, tray, lone] = ['oven', 'tray', 'lone'].map((id) =>
      layout.node(id),
    );
    expect(oven!.radius).toBe(40);
    const { hypot } = Math;
    expect(
      hypot(tray!.x - oven!.x, tray!.y - oven!.y, tray!.z - oven!.z),
    ).toBeCloseTo(Math.max(80, 48 + LINE_ROOM));
    expect([lone!.x, lone!.y, lone!.z].every(Number.isFinite)).toBe(true);
    expect(layout.isTight(new Set(['oven']), more.links)).toBe(true);

    layout.heat(1, false);
    expect(layout.node('mixer')).toMatchObject(place);
    expect(layout.isTight(new Set(['oven']), more.links)).toBe(false);
  });

  it('puts all back that is dragged when one of them is gone', () => {
    const layout = engine();
    settle(layout);
    const { x, y, z } = layout.node('packer');
    layout.beginDrag(['packer', 'scale'], false);
    layout.dragTo(place);
    layout.setGraph(more);
    expect(layout.dragged).toEqual([]);
    expect(layout.node('packer')).toMatchObject({ x, y, z, fx: null });
    arrange(layout);
  });
});

describe('the form of a node', () => {
  it('is its own, else the one that follows from its shape', () => {
    const shape = handShape();
    const size = 10;
    const forms = graphOf({
      nodes: [
        { id: 'circle', size },
        { id: 'square', size, shape: 'square' },
        { id: 'picture', size, shape },
        { id: 'sphere', size, shape: 'square', shape3D: 'sphere' },
        { id: 'cube', size, shape, shape3D: 'cube' },
        { id: 'mesh', size, shape: 'square', shape3D: handMesh() },
        // All corners in one place.
        {
          id: 'faulty',
          size,
          shape: 'square',
          shape3D: { corners: [1, 1, 1], triangles: [0, 0, 0] },
        },
      ],
      links: [],
    });
    const layout = new Engine3D(forms, new Map(), {
      tick: () => {},
      settled: () => {},
    });
    const measures = (id: string) => {
      const { radius, square, body, solid } = layout.node(id);
      return [radius, square, body, solid !== null];
    };
    const side = (size * Math.sqrt(Math.PI)) / 2;
    const cube = [side, true, side * Math.sqrt(3), false];
    const sphere = [size, false, size, false];

    expect(measures('circle')).toEqual(sphere);
    expect(measures('sphere')).toEqual(sphere);
    expect(measures('square')).toEqual(cube);
    expect(measures('cube')).toEqual(cube);
    expect(measures('mesh')).toEqual([size, false, size, true]);
    // The form that follows from the shape.
    expect(measures('faulty')).toEqual(cube);
    expect(measures('picture')).toEqual([size, false, size, true]);
  });

  it('has a plate for its size when the lines have a width in px', () => {
    const { drawing } = handShape() as { drawing: Drawing };
    const line: DrawnLine = {
      ...{ color: 'red', width: 2, fixed: true },
      ...{ join: 'round', cap: 'round' },
    };
    const forms = drawing.forms.map((form) => ({ ...form, line }));
    const shape = { drawing: { ...drawing, forms } };
    const sizes = [10, 11, 40];
    const nodes = sizes.map((size) => ({ id: `n${size}`, size, shape }));
    const layout = new Engine3D(graphOf({ nodes, links: [] }), new Map(), {
      tick: () => {},
      settled: () => {},
    });
    const [a, b, c] = sizes.map((size) => layout.node(`n${size}`).solid);
    expect(b).toBe(a);
    expect(c!.reach).toBeLessThan(a!.reach);
  });
});
