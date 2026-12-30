import type { RefObject } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, GraphState } from '../../core/types.js';
import { Popover } from '../ui/Popover.js';
import { Slider } from '../ui/Slider.js';
import { Switch } from '../ui/Switch.js';

interface SettingsPopoverProps {
  id: string;
  graph: ForceGraphHandle;
  state: GraphState;
  texts: GraphTexts;
  /** The button that opens and closes it. */
  button: RefObject<HTMLElement | null>;
}

/** The settings that change how the graph is drawn, in their popover. */
export function SettingsPopover({
  id,
  graph,
  state,
  texts,
  button,
}: SettingsPopoverProps) {
  const { sliders } = graph.settings();
  return (
    <Popover
      id={id}
      name={texts.settings}
      button={button}
      onClose={() => graph.close('settings')}
    >
      <h2 className="sfg-section-label">{texts.settings}</h2>
      <Switch
        label={texts.nodeLabels}
        checked={state.nodeLabels}
        onChange={graph.setNodeLabels}
      />
      <Switch
        label={texts.linkLabels}
        checked={state.linkLabels}
        onChange={graph.setLinkLabels}
      />
      <Slider
        label={texts.linkDistance}
        value={state.linkDistance}
        {...sliders.linkDistance}
        onChange={graph.setLinkDistance}
      />
      <Slider
        label={texts.repulsion}
        value={state.repulsion}
        {...sliders.repulsion}
        onChange={graph.setRepulsion}
      />
      {state.limit !== null && (
        <Slider
          label={texts.nodeLimit}
          value={state.limit.nodes}
          {...sliders.limit}
          // Nodes that come and go with every step would be of no use.
          onChange={(value, final) => {
            if (final) graph.setLimit(value);
          }}
        />
      )}
    </Popover>
  );
}
