/** An application of the main and the React entry, for its weight only. */
import { createForceGraph } from 'sirdar-force-graph';
import { ForceGraph, useGraphState } from 'sirdar-force-graph/react';

// Given away, so that nothing of them is left out of the build.
Object.assign(globalThis, { createForceGraph, ForceGraph, useGraphState });
