/** The entries load and the component renders without a document. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import * as graph3D from '../../src/3d/index.js';
import * as core from '../../src/core/index.js';
import { ForceGraph, useGraphState } from '../../src/react/index.js';

it('renders the frame, the placeholder and unavailable parts', () => {
  expect(typeof document).toBe('undefined');
  expect(typeof core.createForceGraph).toBe('function');
  expect(typeof graph3D.createStage3D).toBe('function');
  const html = renderToString(
    createElement(ForceGraph, {
      nodes: [{ id: 'a' }],
      links: [],
      load3D: () => new Promise<never>(() => {}),
      placeholder: createElement('p', null, 'Loading'),
    }),
  );
  expect(html).toContain('class="sfg"');
  expect(html).toContain('class="sfg-host"');
  expect(html).toContain('Loading');
  expect(html).toContain('aria-label="Fit" aria-disabled="true"');
  expect(html).toContain('aria-label="3D view"');
  expect(html).not.toMatch(/ style=|<style|<svg class="sfg-svg"/);
});

it('gives no state for a null handle', () => {
  const Probe = () => String(useGraphState(null));
  expect(renderToString(createElement(Probe))).toBe('null');
});

it('reads an SVG, without its colours', () => {
  const text =
    '<svg><rect width="4" height="4"/><path fill="red" d="M1 1h1v1"/></svg>';
  expect(core.svgShape(text)).toMatchObject({
    drawing: { forms: [{ fill: '#000' }, { fill: '#000' }], holes: false },
  });
});
