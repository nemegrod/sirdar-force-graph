import { expect, it } from 'vitest';
import * as graph3D from '../../src/3d/index.js';
import * as core from '../../src/core/index.js';
import * as react from '../../src/react/index.js';

it('exports these names from the main entry and no other', () => {
  expect(Object.keys(core).sort()).toEqual(['createForceGraph', 'svgShape']);
});

it('exports these names from the React entry and no other', () => {
  expect(Object.keys(react).sort()).toEqual(['ForceGraph', 'useGraphState']);
});

it('exports one name from the 3D entry', () => {
  expect(Object.keys(graph3D)).toEqual(['createStage3D']);
});
