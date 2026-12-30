// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/settings.js';
import type { Graph } from '../../src/core/data/graph.js';
import type { LayoutKind } from '../../src/core/index.js';
import {
  LayoutEngine,
  type Arrangement,
} from '../../src/core/stage/layout-engine.js';
import { layoutTargets } from '../../src/core/stage/layout-targets.js';
import {
  graphOf,
  linksOf,
  sized,
  smallGraph,
  starGraph,
} from '../helpers/graphs.js';

const graph = graphOf(smallGraph());

const engineOf = (of: Graph) =>
  new LayoutEngine(of, {
    tick: () => {},
    settled: () => {},
    fail: (error) => {
      throw error;
    },
  });

const everything = (of: Graph, changes: Partial<Arrangement> = {}) => ({
  nodes: new Set(of.nodes.keys()),
  links: of.links,
  layout: 'force' as const,
  focusRoot: null,
  linkDistance: 80,
  repulsion: 200,
  settings: DEFAULT_SETTINGS,
  fontSize: 12,
  ...changes,
});

/** An arranged engine that has taken its first steps. */
function engine() {
  const layout = engineOf(graph);
  layout.arrange(everything(graph));
  layout.advance(30);
  return layout;
}

const place = (layout: LayoutEngine, name: string) => {
  const { x, y } = layout.node(name);
  return { x, y };
};

describe('nodes of different size in a settled layout', () => {
  const hubGraph = graphOf(starGraph());

  it.each(['force', 'layered', 'radial', 'grouped'] as const)(
    'do not overlap: %s',
    (kind) => {
      const layout = engineOf(hubGraph);
      layout.arrange(everything(hubGraph, { layout: kind }));
      // More than the steps of a whole run.
      layout.advance(300);

      const placed = [...hubGraph.nodes.keys()].map((id) => layout.node(id));
      expect(new Set(placed.map((n) => n.radius)).size).toBeGreaterThan(1);
      expect(layout.node('hub').radius).toBe(22);
      placed.forEach((a, i) => {
        for (const b of placed.slice(i + 1)) {
          expect(
            Math.hypot(a.x - b.x, a.y - b.y),
            `${a.id} ${b.id}`,
          ).toBeGreaterThanOrEqual(a.radius + b.radius);
        }
      });
    },
  );
});

describe('a settled layout', () => {
  const settle = (kind: LayoutKind) => {
    const layout = engineOf(graph);
    layout.arrange(everything(graph, { layout: kind }));
    // More than the steps of a whole run.
    layout.advance(300);
    // The engine's nodes have the places; the graph's say the groups.
    return [...graph.nodes.values()].map(({ id, group, level }) => {
      const { x, y, radius, reach } = layout.node(id);
      return { id, group, level, radius, reach, x, y };
    });
  };

  it.each(['layered', 'radial'] as const)(
    'has every node in its row or on its ring: %s',
    (kind) => {
      const placed = settle(kind);
      const targets = layoutTargets(kind, placed, graph.links, {
        focusRoot: null,
        linkDistance: 80,
        minLinkLength: DEFAULT_SETTINGS.spacing.minLinkLength,
      });
      expect(targets.size).toBe(graph.nodes.size);
      for (const { id, x, y } of placed) {
        const target = targets.get(id)!;
        const off =
          target.kind === 'row'
            ? y - target.y
            : target.kind === 'ring'
              ? Math.hypot(x, y) - target.r
              : NaN;
        // Under half of what parts two rows or rings.
        expect(Math.abs(off), id).toBeLessThan(40);
      }
    },
  );

  it('has every node nearest the middle of its own group: grouped', () => {
    const placed = settle('grouped');
    const groups = [...new Set(placed.map((n) => n.group))];
    expect(groups.length).toBeGreaterThan(3);
    const middles = groups.map((group) => {
      const own = placed.filter((n) => n.group === group);
      const mean = (axis: 'x' | 'y') =>
        own.reduce((sum, n) => sum + n[axis], 0) / own.length;
      return { group, x: mean('x'), y: mean('y') };
    });
    for (const { id, group, x, y } of placed) {
      const [nearest] = middles.toSorted(
        (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
      );
      expect(nearest!.group, id).toBe(group);
    }
  });
});

describe('two large linked nodes', () => {
  // The slider asks for 30 px.
  const loops = (name: string) =>
    Array.from({ length: 30 }, () => `${name}>${name}`);
  const pair = graphOf(sized(linksOf(...loops('a'), ...loops('b'), 'a>b')));

  it('settle far apart enough for a line between their outlines', () => {
    const layout = engineOf(pair);
    layout.arrange(everything(pair, { linkDistance: 30, repulsion: 0 }));
    layout.advance(300);

    const [a, b] = [layout.node('a'), layout.node('b')];
    expect([a.radius, b.radius]).toEqual([22, 22]);
    // The link aims at 22 + 22 + 40; the pull to the middle shortens it a
    // little. The slider and the collision alone would give 56.
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    expect(distance).toBeGreaterThan(22 + 22 + 34);
    expect(distance).toBeLessThanOrEqual(22 + 22 + 40 + 1e-6);
  });
});

describe('layout engine with pins', () => {
  it('restore leaves a pinned node and returns an unpinned one', () => {
    const layout = engine();
    const snapshot = layout.snapshot();
    const [leaf1, leaf2] = [place(layout, 'leaf1'), place(layout, 'leaf2')];
    for (const name of ['leaf1', 'leaf2']) {
      layout.beginDrag([name], false);
      layout.dragTo({ x: 500, y: 500 });
      layout.endDrag();
    }

    layout.setPins(new Set(['leaf1']));
    layout.restore(snapshot);

    expect(place(layout, 'leaf1')).toEqual({ x: 500, y: 500 });
    expect(place(layout, 'leaf2')).toEqual(leaf2);
    expect(leaf1).not.toEqual({ x: 500, y: 500 });
  });

  it('snapshot records a dragged node at its place before the drag', () => {
    const layout = engine();
    const from = place(layout, 'leaf1');

    layout.beginDrag(['leaf1'], false);
    layout.dragTo({ x: 500, y: 500 });

    expect(layout.snapshot().positions.get('leaf1')).toEqual(from);
  });

  it('drags several by one offset and puts all back, fixed when pinned', () => {
    const layout = engine();
    layout.setPins(new Set(['leaf2']));
    const names = ['leaf1', 'leaf2', 'hub'];
    const before = names.map((name) => place(layout, name));

    layout.beginDrag(names, false);
    layout.dragTo({ x: before[0]!.x + 30, y: before[0]!.y - 20 });
    names.forEach((name, index) => {
      expect(place(layout, name).x).toBeCloseTo(before[index]!.x + 30);
      expect(place(layout, name).y).toBeCloseTo(before[index]!.y - 20);
    });
    const { positions } = layout.snapshot();
    expect(names.map((name) => positions.get(name))).toEqual(before);

    layout.cancelDrag();
    expect(names.map((name) => place(layout, name))).toEqual(before);
    const fixed = names.map((name) => layout.node(name).fx ?? null);
    expect(fixed).toEqual([null, before[1]!.x, null]);
  });

  it('placeAround keeps a pinned newcomer and the angles of the others', () => {
    const layout = engine();
    layout.setPins(new Set(['leaf1']));
    const leaf1 = place(layout, 'leaf1');
    const centre = place(layout, 'hub');

    layout.placeAround('hub', ['leaf1', 'leaf2']);

    expect(place(layout, 'leaf1')).toEqual(leaf1);
    // The second of two is opposite the first.
    expect(place(layout, 'leaf2').x).toBeCloseTo(centre.x - 80);
    expect(place(layout, 'leaf2').y).toBeCloseTo(centre.y);
  });

  it('keeps a pinned node fixed when held nodes are freed', () => {
    const layout = engine();
    layout.setPins(new Set(['leaf1']));
    const [leaf1, leaf2] = [place(layout, 'leaf1'), place(layout, 'leaf2')];

    layout.heat(1, {
      animate: true,
      held: new Set(['leaf1', 'leaf2']),
    });
    layout.stop();
    layout.advance(30);

    expect(place(layout, 'leaf1')).toEqual(leaf1);
    expect(place(layout, 'leaf2')).not.toEqual(leaf2);
  });
});

describe('layout engine with several changes of layout', () => {
  const arrange = (layout: LayoutEngine, kind: LayoutKind) =>
    layout.arrange(everything(graph, { layout: kind }));

  it('keeps no force of the layouts before the last one', () => {
    const [changed, straight] = [engine(), engine()];
    for (const kind of ['layered', 'radial', 'grouped', 'force'] as const) {
      arrange(changed, kind);
    }
    arrange(straight, 'force');

    changed.advance(30);
    straight.advance(30);

    for (const id of graph.nodes.keys()) {
      const { x, y } = straight.node(id);
      expect(changed.node(id).x).toBeCloseTo(x);
      expect(changed.node(id).y).toBeCloseTo(y);
    }
  });
});

describe('the settings of the layout', () => {
  const distance = (changes: Parameters<typeof everything>[1]) => {
    const pair = graphOf(sized(linksOf('a>b')));
    const layout = engineOf(pair);
    layout.arrange(everything(pair, { repulsion: 0, ...changes }));
    layout.advance(300);
    const [a, b] = [layout.node('a'), layout.node('b')];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const { layout, spacing } = DEFAULT_SETTINGS;

  it('decide on distance, reach and the pull to the middle', () => {
    const own = (changes: {
      layout?: Partial<typeof layout>;
      spacing?: Partial<typeof spacing>;
    }) => ({
      ...DEFAULT_SETTINGS,
      layout: { ...layout, ...changes.layout },
      spacing: { ...spacing, ...changes.spacing },
    });
    const usual = distance({});

    const long = own({ spacing: { minLinkLength: 200 } });
    expect(distance({ settings: long })).toBeGreaterThan(200);
    const wide = own({ spacing: { aroundNode: 100 } });
    expect(distance({ settings: wide })).toBeGreaterThan(180);
    const strong = own({ layout: { centrePull: 0.5 } });
    expect(distance({ settings: strong })).toBeLessThan(usual);
    const near = own({ layout: { repulsionReach: 1 } });
    expect(distance({ settings: near, repulsion: 800 })).toBeCloseTo(usual, 0);
    expect(distance({ repulsion: 800 })).toBeGreaterThan(usual + 5);
  });
});
