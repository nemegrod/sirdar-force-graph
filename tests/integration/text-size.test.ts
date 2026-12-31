/** The size of the text in the 2D graph, and what 1x of it is. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutEngine } from '../../src/core/stage/layout-engine.js';
import type { GraphOptions } from '../../src/core/index.js';
import {
  camera,
  closeAll,
  open,
  places,
  settle,
  settled,
  svg,
  transform,
} from '../helpers/page.js';
import { setReducedMotion } from '../helpers/setup.js';

/** What `--sfg-font-size` gives; no style sheet is there in jsdom. */
let sheet: HTMLStyleElement;
const variable = (px: number) => {
  sheet.textContent = `.sfg-stage { font-size: ${px}px }`;
};
beforeEach(() => {
  sheet = document.createElement('style');
  document.head.append(sheet);
});
afterEach(() => {
  closeAll();
  sheet.remove();
});

const inForce = () => svg().style.fontSize;
const sizeOf = (element: Element) => getComputedStyle(element).fontSize;
const show = async (options: Partial<GraphOptions> = {}) => {
  const { graph } = await open(options);
  await settled();
  const seen = () => [[...places()], transform()];
  return { graph, seen };
};

it('is set on the drawing alone, moves nothing and is taken back', async () => {
  const { graph, seen } = await show({
    settings: { zoom: { max: 20, maxFit: 20 } },
  });
  const before = seen();
  const heat = vi.spyOn(LayoutEngine.prototype, 'heat');
  expect(svg().hasAttribute('style')).toBe(false);
  expect(graph.state()).toMatchObject({
    textSize: 12,
    normal: { textSize: 12 },
  });

  graph.setTextSize(99);
  await settled();
  expect(inForce()).toBe('36px');
  expect(graph.state().textSize).toBe(36);
  expect(sizeOf(document.querySelector('.sfg-stage')!)).not.toBe('36px');
  expect(seen()).toEqual(before);
  expect(heat).not.toHaveBeenCalled();

  // The next fit takes in the larger labels.
  graph.fit();
  await settled();
  const large = camera().k;
  graph.setTextSize(12);
  await settle();
  expect(inForce()).toBe('12px');
  graph.fit();
  await settled();
  expect(large).toBeLessThan(camera().k);
  expect(heat).not.toHaveBeenCalled();

  graph.setTextSize(36);
  graph.resetLayout();
  await settled();
  expect(inForce()).toBe('');
  expect(graph.state().textSize).toBe(12);
});

it('follows the variable until a size is chosen', async () => {
  variable(14);
  const { graph, seen } = await show();
  const before = seen();
  expect(inForce()).toBe('');
  expect(graph.state()).toMatchObject({
    textSize: 14,
    normal: { textSize: 14 },
  });

  variable(20);
  graph.update({});
  await settled();
  expect(inForce()).toBe('');
  expect(graph.state()).toMatchObject({
    textSize: 20,
    normal: { textSize: 20 },
  });
  expect(seen()).toEqual(before);

  graph.setTextSize(30);
  variable(16);
  graph.update({});
  await settle();
  expect(inForce()).toBe('30px');
  expect(graph.state()).toMatchObject({
    textSize: 30,
    normal: { textSize: 16 },
  });
  // The same settings once more replace no choice, another normal does.
  graph.update({ settings: { sliders: { textSize: { max: 40 } } } });
  await settle();
  expect(inForce()).toBe('30px');
  graph.update({ settings: { sliders: { textSize: { normal: 18 } } } });
  await settle();
  expect(inForce()).toBe('18px');
  expect(graph.state()).toMatchObject({
    textSize: 18,
    normal: { textSize: 18 },
  });

  // Read when it is asked for, with no update between.
  graph.update({ settings: undefined });
  variable(24);
  graph.resetLayout();
  expect(graph.state().textSize).toBe(24);
  await settle();
  expect(inForce()).toBe('');
});

it('moves a name that stands beside a mark', async () => {
  const { graph } = await show({
    nodes: [{ id: 'a' }, { id: 'b' }],
    links: [
      {
        source: 'a',
        target: 'b',
        label: 'to',
        labelAlways: true,
        mark: { text: 'x' },
      },
    ],
  });
  const place = () => {
    const name = document.querySelector('.sfg-link-label')!;
    return [
      name.getAttribute('transform'),
      name.getAttribute('y'),
      name.getAttribute('dy'),
    ];
  };
  const before = place();
  graph.setTextSize(36);
  await settled();
  expect(place()).not.toEqual(before);
});

it('ends the following of a layout that still settles', async () => {
  const { graph } = await show();
  setReducedMotion(false);
  const moves = async (command: () => void) => {
    graph.resetLayout();
    await settle();
    command();
    await settle();
    const before = transform();
    await settled();
    return transform() !== before;
  };
  expect(await moves(() => {})).toBe(true);
  expect(await moves(() => graph.setTextSize(20))).toBe(false);
});
