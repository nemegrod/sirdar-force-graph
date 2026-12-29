import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphLink, GraphNode } from '../../src/core/index.js';
import { bakery, handMesh, handShape } from '../helpers/graphs.js';
import {
  at,
  closeAll,
  drag,
  marked,
  mouse,
  names,
  node,
  open,
  places,
  settle,
  settled,
  tooltipLines,
  transform,
} from '../helpers/page.js';

afterEach(closeAll);

const { nodes, links } = bakery();
const less = (...ids: string[]) => ({
  nodes: nodes.filter(({ id }) => !ids.includes(id)),
  links: links.filter(
    ({ source, target }) => !ids.includes(source) && !ids.includes(target),
  ),
});
const altered = (id: string, change: Partial<GraphNode>) =>
  nodes.map((each) => (each.id === id ? { ...each, ...change } : each));
const apart = (a: string, b: string) =>
  Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);

describe('(a) what stays and what goes', () => {
  it('keeps the state of nodes that stay and drops the rest', async () => {
    const { graph } = await open();
    await drag('Oven', 150, 90);
    await drag('Cooler', 90, 150);
    const oven = at('Oven');
    graph.select('cooler');
    graph.highlight('mixer');
    graph.hide('spare');
    graph.remove('trolley');
    graph.focus('mixer');
    await settled();

    graph.update(less('cooler'));
    await settled();

    expect(names()).toEqual(['Bakery', 'Machine', 'Mixer', 'Oven']);
    expect(at('Oven')).toEqual(oven);
    expect(marked('is-pinned')).toEqual(['Oven']);
    expect(graph.state()).toMatchObject({
      selection: null,
      highlight: { id: 'mixer' },
      focus: { node: { id: 'mixer' } },
      removed: 1,
    });
    graph.showFullGraph();
    await settled();
    expect(graph.state().hidden).toBe(1);

    graph.focus('mixer');
    await settled();
    graph.update(less('mixer'));
    await settled();
    expect(graph.state()).toMatchObject({ focus: null, highlight: null });
    expect(names()).toContain('Packer');
  });

  it('keeps keyboard focus on a node that stays', async () => {
    const { graph } = await open();
    node('Oven').focus();
    graph.update(less('spare'));
    await settled();
    expect(document.activeElement).toBe(node('Oven'));
  });
});

describe('(b) a new node', () => {
  const fresh: GraphNode = { id: 'timer', label: 'Timer' };
  const link: GraphLink = { source: 'timer', target: 'oven' };

  it('appears near its neighbour, and in a focus when it is brought in', async () => {
    const { graph } = await open();
    graph.update({ nodes: [...nodes, fresh], links: [...links, link] });
    await settled();
    expect(apart('Timer', 'Oven')).toBeLessThan(200);

    graph.focus('mixer');
    await settled();
    const other = { id: 'fan', label: 'Fan' };
    graph.update({
      nodes: [...nodes, fresh, other],
      links: [...links, link, { source: 'fan', target: 'oven' }],
    });
    await settled();
    expect(names()).not.toContain('Fan');
    graph.expand('oven');
    await settled();
    expect(names()).toContain('Fan');
  });
});

describe('(c) the layout and the camera', () => {
  it.each(['force', 'layered', 'radial', 'grouped'] as const)(
    'keeps zoom and position in %s',
    async (kind) => {
      const { graph } = await open({ settings: { layout: { kind } } });
      const seen = transform();
      graph.update({
        nodes: [...nodes, { id: 'timer' }],
        links: [...links, { source: 'timer', target: 'oven' }],
      });
      await settled();
      expect(transform()).toBe(seen);
      expect([...places().values()].join()).not.toMatch(/NaN|Infinity/);
    },
  );

  it('arranges again for another level, in rows and not in force', async () => {
    const { graph } = await open({ settings: { layout: { kind: 'layered' } } });
    const y = (name: string) => at(name)[1];
    // By its links it is far down; no other node gives a level.
    const moved = async (act: () => void) => {
      const old = places().get('Machine');
      act();
      await vi.waitFor(() => expect(places().get('Machine')).not.toBe(old), {
        timeout: 4000,
      });
      await settled();
    };
    await moved(() =>
      graph.update({ nodes: altered('Machine', { level: 0 }) }),
    );
    const others = names().filter((name) => name !== 'Machine');
    for (const name of others) expect(y('Machine')).toBeLessThan(y(name));

    await moved(() => graph.setLayout('force'));
    const before = places();
    graph.update({ nodes: altered('Machine', { level: 4 }) });
    await settled();
    expect(places()).toEqual(before);
  });

  it('fits the graph when no node was shown before', async () => {
    const { graph } = await open({ nodes: [], links: [] });
    expect(graph.state().message).toBe('noNodes');
    const seen = transform();
    graph.update({ nodes, links });
    await settled();
    expect(names()).toHaveLength(nodes.length);
    expect(transform()).not.toBe(seen);
  });
});

describe('(d) another look', () => {
  it('is drawn and moves nothing', async () => {
    const { graph } = await open();
    const before = places();
    const oven = node('Oven');
    const [first, ...others] = links;
    graph.update({
      nodes: altered('oven', { color: 'red', shape: 'square', label: 'Kiln' }),
      links: [{ ...first!, id: undefined, width: 4 }, ...others],
    });
    await settled();
    const kiln = node('Kiln');
    expect(kiln).toBe(oven);
    expect(kiln.querySelector('rect')).not.toBeNull();
    expect(kiln.getAttribute('transform')).toBe(before.get('Oven'));
    before.delete('Oven');
    for (const [name, place] of before) expect(places().get(name)).toBe(place);
    mouse('mouseover', kiln);
    expect(tooltipLines()).toEqual(['Kiln', '3 links']);
  });

  it('moves nodes for a size only when they have too little room', async () => {
    const { graph } = await open();
    const before = places();
    graph.update({ nodes: altered('spare', { size: 7 }) });
    await settled();
    expect(places()).toEqual(before);

    graph.update({ nodes: altered('mixer', { size: 90 }) });
    await settled();
    expect(places()).not.toEqual(before);
    expect(apart('Mixer', 'Oven')).toBeGreaterThan(90);
  });
});

describe('(e) equal content', () => {
  it('changes nothing, given anew again and again', async () => {
    const onChange = vi.fn();
    const { graph } = await open({
      onChange,
      isVisible: ({ id }) => id !== 'spare',
      settings: { texts: { graphName: 'Plan' } },
    });
    graph.select('oven');
    await settle();
    const page = document.body.innerHTML;
    const state = graph.state();
    onChange.mockClear();
    for (let i = 0; i < 3; i += 1) {
      graph.update({
        ...structuredClone(bakery()),
        isVisible: ({ id }) => id !== 'spare',
        settings: { texts: { graphName: 'Plan' } },
      });
      await settle();
    }
    expect(document.body.innerHTML).toBe(page);
    expect(graph.state()).toBe(state);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("members of the application's own", () => {
  const priced = (price: number) =>
    bakery().nodes.map((each) =>
      each.id === 'oven' ? { ...each, facts: { price } } : each,
    );

  it('are told once when they alter, and nothing is drawn', async () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();
    const seen: unknown[] = [];
    const { graph } = await open({
      nodes: priced(1),
      onChange,
      onSelect,
      nodeTooltip: (given) => {
        seen.push(given);
        return null;
      },
    });
    const listener = vi.fn();
    graph.subscribe(listener);
    graph.select('oven');
    await settle();
    const page = document.body.innerHTML;
    for (const spy of [onChange, onSelect, listener]) spy.mockClear();

    const nodes = priced(2);
    const oven = nodes.find(({ id }) => id === 'oven');
    graph.update({ nodes });
    await settled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.body.innerHTML).toBe(page);
    expect(graph.state().selection).toBe(oven);
    expect(graph.node('oven')!.node).toBe(oven);

    // Equal content in new objects: no news, and the object stays.
    graph.update({ nodes: priced(2) });
    await settled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(graph.state().selection).toBe(oven);
    expect(graph.node('oven')!.node).toBe(oven);
    mouse('mouseover', node('Oven'));
    expect(seen).toEqual([oven]);
    expect(seen[0]).toBe(oven);
  });

  it('of a link reach its functions and tell nothing', async () => {
    const onChange = vi.fn();
    const linkTooltip = vi.fn(() => null);
    const { graph } = await open({ onChange, linkTooltip });
    onChange.mockClear();
    const noted = links.map((link) => ({ ...link, note: 'new' }));
    graph.update({ links: noted });
    await settle();
    expect(onChange).not.toHaveBeenCalled();
    mouse('mouseover', document.querySelector('path.sfg-link-hit')!);
    expect(linkTooltip).toHaveBeenCalledWith(noted[0], expect.anything());
  });

  it('do not go round when the application makes its nodes at each change', async () => {
    const onChange = vi.fn();
    const { graph } = await open();
    graph.update({
      onChange: () => {
        onChange();
        graph.update({ nodes: priced(3) });
      },
    });
    graph.select('oven');
    await settle();
    await settled();
    // The selection, and once the price that is new.
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe('shapes and meshes', () => {
  const shaped = () =>
    bakery().nodes.map((each) =>
      each.id === 'oven' || each.id === 'mixer'
        ? { ...each, shape: handShape('teal'), shape3D: handMesh() }
        : each,
    );
  const warn = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

  it('given anew with equal content change and tell nothing', async () => {
    const warned = warn();
    const onChange = vi.fn();
    const { graph } = await open({ nodes: shaped(), onChange });
    await settle();
    const page = document.body.innerHTML;
    const state = graph.state();
    const oven = graph.node('oven')!.node;
    onChange.mockClear();
    for (let i = 0; i < 3; i += 1) {
      graph.update({ nodes: shaped() });
      await settled();
    }
    expect(document.body.innerHTML).toBe(page);
    expect(graph.state()).toBe(state);
    expect(graph.node('oven')!.node).toBe(oven);
    expect(onChange).not.toHaveBeenCalled();
    expect(warned).not.toHaveBeenCalled();
  });

  it('that cannot be used are warned of once for each delivery', async () => {
    const warned = warn();
    const address = 'url(https://example.org/x.svg#a)';
    const faulty = (...extra: GraphNode[]): GraphNode[] => [
      ...altered('oven', { shape: handShape(address) }),
      ...extra,
    ];
    const one = '1 node has a shape, shape3D or image that cannot be used';
    const { graph } = await open({ nodes: faulty() });
    expect(warned.mock.calls).toEqual([[`sirdar-force-graph: ${one}`]]);
    expect(document.body.innerHTML).not.toContain('example.org');

    // The same faults in new objects: nothing more is said.
    warned.mockClear();
    graph.update({ nodes: faulty() });
    await settled();
    expect(warned).not.toHaveBeenCalled();

    graph.update({ nodes: faulty({ id: 'oven' }) });
    await settled();
    expect(warned.mock.calls).toEqual([
      [`sirdar-force-graph: 1 node was ignored; see state().ignored. ${one}`],
    ]);

    warned.mockClear();
    graph.update({
      nodes: faulty({ id: 'oven' }, {
        id: 'timer',
        shape3D: null,
      } as unknown as GraphNode),
      links: [...links, { source: 'oven', target: 'gone' }],
    });
    await settled();
    expect(warned.mock.calls).toEqual([
      [
        'sirdar-force-graph: 1 node and 1 link were ignored; see state().ignored. ' +
          '2 nodes have a shape, shape3D or image that cannot be used',
      ],
    ]);

    warned.mockClear();
    graph.update({ nodes, links });
    await settled();
    expect(warned).not.toHaveBeenCalled();
  });
});
