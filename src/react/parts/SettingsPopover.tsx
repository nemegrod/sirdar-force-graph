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
  const { textSize, linkDistance, repulsion, limit } = sliders;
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
        label={texts.textSize}
        read={() => graph.state().textSize}
        range={textSize}
        text={(value) => texts.factor(value / textSize.normal)}
        onChange={graph.setTextSize}
      />
      <Slider
        label={texts.linkDistance}
        read={() => graph.state().linkDistance}
        range={linkDistance}
        text={(value) => texts.factor(value / linkDistance.normal)}
        onChange={graph.setLinkDistance}
      />
      <Slider
        label={texts.repulsion}
        read={() => graph.state().repulsion}
        range={repulsion}
        text={(value) => texts.factor(value / repulsion.normal)}
        onChange={graph.setRepulsion}
      />
      {state.limit !== null && limit.normal !== null && (
        <Slider
          label={texts.nodeLimit}
          read={() => graph.state().limit?.nodes ?? limit.min}
          range={{ ...limit, normal: limit.normal }}
          text={String}
          // Nodes that come and go with every step would be of no use.
          onRelease
          onChange={graph.setLimit}
        />
      )}
    </Popover>
  );
}
