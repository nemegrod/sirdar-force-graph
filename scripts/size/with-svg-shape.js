/** The same application with pictures from SVG texts, for its weight only. */
import { createForceGraph, svgShape } from 'sirdar-force-graph';
import { ForceGraph, useGraphState } from 'sirdar-force-graph/react';

// Given away, so that nothing of them is left out of the build.
Object.assign(globalThis, {
  createForceGraph,
  ForceGraph,
  svgShape,
  useGraphState,
});
