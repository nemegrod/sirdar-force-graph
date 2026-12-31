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
        centrePull: 0.05,
        repulsionReach: 600,
      },
      sliders: {
        textSize: { min: 8, normal: 12, max: 36, step: 1 },
        linkDistance: { min: 30, normal: 80, max: 200, step: 10 },
        repulsion: { min: 50, normal: 300, max: 800, step: 50 },
        limit: { min: 100, normal: null, max: 3000, step: 100 },
      },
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
      layout: { kind: 'radial', centrePull: undefined },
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
    [{ sliders: { repulsion: { min: 100, max: 10 } } }],
    [{ sliders: { linkDistance: { min: -1, normal: 0, max: 0 } } }],
    [{ sliders: { linkDistance: { step: 0 }, repulsion: { step: '50' } } }],
    [{ sliders: { textSize: { min: 0, normal: NaN, max: Infinity } } }],
    [{ sliders: { limit: { min: 0, normal: 0, max: 2.5, step: 0.5 } } }],
    [{ sliders: { limit: { normal: '20' } } }],
    [{ sliders: { limit: { normal: null } } }],
    [{ sliders: { limit: null } }],
    [{ sliders: null }],
    // The names of before.
    [{ layout: { linkDistance: 160, repulsion: 100 }, limit: { nodes: 20 } }],
    [{ selection: { max: 0 } }],
    [{ selection: { max: 2.5 } }],
    [{ selection: { max: '3' } }],
    [{ selection: null }],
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

  it('take each member of a slider by itself', () => {
    const { sliders } = resolveSettings({
      sliders: {
        linkDistance: { normal: 100 },
        repulsion: { max: 400, step: 0 },
        textSize: { min: 6, normal: undefined },
        limit: { normal: 250 },
      },
    });
    expect(sliders).toEqual({
      linkDistance: { min: 30, normal: 100, max: 200, step: 10 },
      repulsion: { min: 50, normal: 300, max: 400, step: 50 },
      textSize: { min: 6, normal: 12, max: 36, step: 1 },
      limit: { min: 100, normal: 250, max: 3000, step: 100 },
    });
  });

  it('reach out to a normal value given, and take a default one in', () => {
    const distance = (given: object) =>
      resolve({ sliders: { linkDistance: given } }).sliders.linkDistance;
    expect(distance({ normal: 500 })).toMatchObject({ min: 30, max: 500 });
    expect(distance({ normal: 5 })).toMatchObject({ min: 5, max: 200 });
    expect(distance({ min: 100 })).toMatchObject({ min: 100, normal: 100 });
    expect(distance({ min: 10, max: 60 })).toMatchObject({ normal: 60 });
    // No range is left: both ends are the defaults, and reach out from there.
    expect(distance({ min: 300, normal: 250, max: 100 })).toMatchObject({
      min: 30,
      max: 250,
    });
    expect(distance({ min: 300, max: 100 })).toMatchObject({
      min: 30,
      normal: 80,
      max: 200,
    });
    expect(distance({ min: 220 })).toMatchObject({ min: 30, max: 200 });

    const limit = (normal: number) =>
      resolveSettings({ sliders: { limit: { normal } } }).sliders.limit;
    expect(limit(20)).toMatchObject({ min: 20, normal: 20, max: 3000 });
    expect(limit(5000)).toMatchObject({ min: 100, max: 5000 });
  });

  it('take the size of the style sheet as that of the text', () => {
    const size = (given: object, fontSize?: number) =>
      resolveSettings({ sliders: { textSize: given } }, fontSize).sliders
        .textSize;
    expect(size({}, 14).normal).toBe(14);
    expect(size({}, 40)).toMatchObject({ normal: 40, max: 40 });
    expect(size({ normal: 16 }, 14).normal).toBe(16);
  });

  it('take the most that fitting enlarges into the zoom range', () => {
    expect(resolveSettings({ zoom: { max: 1.2 } }).zoom.maxFit).toBe(1.2);
    expect(resolveSettings({ zoom: { min: 2 } }).zoom.maxFit).toBe(2);
  });

  it('are new and frozen throughout, and hold no object given', () => {
    const given = {
      sliders: { repulsion: { min: 0, normal: 5, max: 10, step: 1 } },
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
