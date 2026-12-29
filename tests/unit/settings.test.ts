import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, resolveSettings } from '../../src/core/settings.js';
import type { GraphSettings } from '../../src/core/index.js';

/** Given as from JavaScript, where nothing checks the types. */
const resolve = (given: object) => resolveSettings(given as GraphSettings);

describe('the settings', () => {
  it('have the documented defaults', () => {
    const { texts, ...rest } = resolveSettings(undefined);
    expect(texts.graphName).toBe('Graph');
    expect(rest).toEqual({
      layout: {
        kind: 'force',
        repulsion: 300,
        linkDistance: 80,
        centrePull: 0.05,
        repulsionReach: 600,
      },
      sliders: {
        repulsion: { min: 50, max: 800, step: 50 },
        linkDistance: { min: 30, max: 200, step: 10 },
        limit: { min: 100, max: 3000, step: 100 },
      },
      limit: { nodes: null },
      spacing: { aroundNode: 6, minLinkLength: 40 },
      tile: { thickness: 4 },
      zoom: { min: 0.2, max: 4, maxFit: 1.5 },
      selection: { max: 1 },
      labels: {
        maxLength: 24,
        hideLinkNamesBelow: 0.6,
        nodes: true,
        links: false,
      },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  });

  it('may be given in part, undefined counting as omitted', () => {
    const settings = resolveSettings({
      layout: { kind: 'radial', repulsion: undefined },
      insets: { bottom: 88 },
      zoom: undefined,
    });
    expect(settings.layout).toEqual({
      ...DEFAULT_SETTINGS.layout,
      kind: 'radial',
    });
    expect(settings.insets).toEqual({ top: 0, right: 0, bottom: 88, left: 0 });
    expect(settings.zoom).toEqual(DEFAULT_SETTINGS.zoom);
  });

  it.each([
    [{ layout: { kind: 'circle' } }],
    [{ layout: { repulsion: -1 } }],
    [{ layout: { linkDistance: 0 } }],
    [{ layout: { centrePull: NaN } }],
    [{ layout: { repulsionReach: 0 } }],
    [{ spacing: { aroundNode: -1, minLinkLength: '40' } }],
    [{ tile: { thickness: 0 } }],
    [{ tile: { thickness: -4 } }],
    [{ tile: { thickness: NaN } }],
    [{ tile: { thickness: Infinity } }],
    [{ tile: { thickness: '8' } }],
    [{ tile: null }],
    [{ zoom: { min: 2, max: 1 } }],
    [{ zoom: { min: 5 } }],
    [{ zoom: { maxFit: 0 } }],
    [{ labels: { maxLength: 2.5 } }],
    [{ labels: { maxLength: 0, hideLinkNamesBelow: -1 } }],
    [{ labels: { nodes: 'no', links: 1 } }],
    [{ insets: { top: -5, left: Infinity } }],
    [{ sliders: { repulsion: { min: 100, max: 10, step: 1 } } }],
    [{ sliders: { linkDistance: { min: 10, max: 100 } } }],
    [{ sliders: { linkDistance: { min: 10, max: 100, step: 0 } } }],
    [{ limit: { nodes: 0 } }],
    [{ limit: { nodes: 2.5 } }],
    [{ limit: { nodes: '20' } }],
    [{ limit: null }],
    [{ sliders: { limit: { min: 0, max: 100, step: 10 } } }],
    [{ selection: { max: 0 } }],
    [{ selection: { max: 2.5 } }],
    [{ selection: { max: '3' } }],
    [{ selection: null }],
    [{ sliders: { limit: { min: 1, max: 100, step: 0.5 } } }],
  ])('count %o as omitted', (given) => {
    expect(resolve(given)).toEqual(resolveSettings({}));
  });

  it('take a maximum for the selection', () => {
    const { selection } = resolveSettings({ selection: { max: 5 } });
    expect(selection).toEqual({ max: 5 });
  });

  it('take a thickness of a tile that is above 0', () => {
    const { tile } = resolveSettings({ tile: { thickness: 0.5 } });
    expect(tile).toEqual({ thickness: 0.5 });
  });

  it('take a starting value into its slider, and not to a step', () => {
    const { layout } = resolveSettings({
      layout: { repulsion: 9999, linkDistance: 83 },
    });
    expect([layout.repulsion, layout.linkDistance]).toEqual([800, 83]);
    const own = resolveSettings({
      sliders: { linkDistance: { min: 100, max: 300, step: 20 } },
    });
    expect(own.layout.linkDistance).toBe(100);
  });

  it('hold a node limit as given, and its slider reaches out to it', () => {
    const slider = (nodes: number) => {
      const { limit, sliders } = resolveSettings({ limit: { nodes } });
      expect(limit).toEqual({ nodes });
      return sliders.limit;
    };
    expect(slider(20)).toEqual({ min: 20, max: 3000, step: 100 });
    expect(slider(250)).toEqual({ min: 100, max: 3000, step: 100 });
    expect(slider(5000)).toEqual({ min: 100, max: 5000, step: 100 });
  });

  it('take the most that fitting enlarges into the zoom range', () => {
    expect(resolveSettings({ zoom: { max: 1.2 } }).zoom.maxFit).toBe(1.2);
    expect(resolveSettings({ zoom: { min: 2 } }).zoom.maxFit).toBe(2);
  });

  it('are new and frozen throughout, and hold no object given', () => {
    const given = {
      sliders: { repulsion: { min: 0, max: 10, step: 1 } },
      texts: { gestures: ['Turn'] },
    };
    const objectsIn = (value: unknown): object[] =>
      typeof value === 'object' && value !== null
        ? [value, ...Object.values(value).flatMap(objectsIn)]
        : [];
    const [one, two, own] = [
      resolveSettings(undefined),
      resolveSettings({ zoom: { min: 9, max: 1 } }),
      resolveSettings(given),
    ].map(objectsIn) as [object[], object[], object[]];
    expect(one.length).toBeGreaterThan(9);
    expect([...one, ...two, ...own].every(Object.isFrozen)).toBe(true);
    const all = [DEFAULT_SETTINGS, given].flatMap(objectsIn);
    all.push(...one, ...two, ...own);
    expect(new Set(all).size).toBe(all.length);
    expect(objectsIn(given).some(Object.isFrozen)).toBe(false);
  });
});
