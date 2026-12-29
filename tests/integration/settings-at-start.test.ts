import { afterEach, expect, it, vi } from 'vitest';
import { createForceGraph } from '../../src/core/index.js';
import type { GraphSettings } from '../../src/core/index.js';
import { linksOf } from '../helpers/graphs.js';
import { LOADED } from '../helpers/setup.js';

let end: (() => void) | undefined;
afterEach(() => {
  end?.();
  document.body.replaceChildren();
});

async function open(settings: GraphSettings) {
  const element = document.createElement('div');
  document.body.append(element);
  const graph = createForceGraph(element, {
    nodes: [{ id: 'a' }, { id: 'b' }],
    links: linksOf('a>b:name'),
    settings,
  });
  end = () => graph.destroy();
  await vi.waitFor(
    () => expect(element.querySelector('g.sfg-node')).not.toBeNull(),
    LOADED,
  );
  const svg = element.querySelector('svg.sfg-svg')!;
  const scale = Number(
    element
      .querySelector('g.sfg-view')!
      .getAttribute('transform')!
      .match(/scale\(([\d.]+)/)![1],
  );
  return { element, svg, scale };
}

it('fits at most at the given largest fit', async () => {
  expect((await open({ zoom: { maxFit: 2.5 } })).scale).toBe(2.5);
});

it('hides text below the given zoom', async () => {
  const { svg } = await open({ labels: { hideLinkNamesBelow: 2 } });
  expect(svg.classList.contains('is-labels-hidden')).toBe(true);
});

it('starts with the given label switches', async () => {
  const { element, svg } = await open({
    labels: { nodes: false, links: true },
  });
  expect(svg.classList.contains('is-labels-hidden')).toBe(true);
  expect(element.querySelectorAll('text.sfg-link-label')).toHaveLength(1);
});
