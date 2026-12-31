/** The names that `sliders` replaces are refused. Checked by the types alone. */
import type { GraphSettings } from 'sirdar-force-graph';

export const refused: GraphSettings[] = [
  // @ts-expect-error The start of the slider is `sliders.linkDistance.normal`.
  { layout: { linkDistance: 160 } },
  // @ts-expect-error The start of the slider is `sliders.repulsion.normal`.
  { layout: { repulsion: 300 } },
  // @ts-expect-error The start of the slider is `sliders.limit.normal`.
  { limit: { nodes: 20 } },
];
