import { useEffect, useId, useRef } from 'react';
import type { RefObject } from 'react';
import { cutLabel } from '../../core/cut-label.js';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, GraphState } from '../../core/types.js';
import { Button } from '../ui/Button.js';

interface ExpansionQuestionProps {
  graph: ForceGraphHandle;
  expansion: NonNullable<GraphState['expansion']>;
  /** The node limit in force. */
  limit: number;
  /** The user has the action "Focus". */
  canFocus: boolean;
  texts: GraphTexts;
  maxLength: number;
  /** The element of the graph, which handles its own presses. */
  stageArea: RefObject<Element | null>;
}

/** Asks what to do with an expansion that would pass the node limit. */
export function ExpansionQuestion({
  graph,
  expansion,
  limit,
  canFocus,
  texts,
  maxLength,
  stageArea,
}: ExpansionQuestionProps) {
  const heading = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const { node, adds, fits, hides } = expansion;
  const label = node.label ?? node.id;
  const short = cutLabel(label, maxLength);

  useEffect(() => {
    // Not stopped: what is pressed does what it would do.
    const press = ({ target }: Event) => {
      const own = [dialog, stageArea].some(
        ({ current }) => target instanceof Node && current?.contains(target),
      );
      if (!own) graph.answerExpansion('cancel');
    };
    window.addEventListener('pointerdown', press, true);
    return () => window.removeEventListener('pointerdown', press, true);
  }, [graph, stageArea]);

  const none = fits === 0;
  return (
    <div
      ref={dialog}
      className="sfg-card sfg-question"
      role="dialog"
      aria-labelledby={heading}
    >
      <h2 id={heading} title={short === label ? undefined : label}>
        {texts.limitQuestion(short)}
      </h2>
      <p>
        {texts.limitAdds(adds, limit)}
        {!none && fits < adds && ` ${texts.limitRoomFor(fits)}`}
      </p>
      <div className="sfg-question-answers">
        <Button
          variant={none ? 'secondary' : 'primary'}
          unavailable={none}
          onClick={() => graph.answerExpansion('makeRoom')}
        >
          {texts.limitMakeRoom}
        </Button>
        {(none || hides > 0) && (
          <p className="sfg-question-note">
            {none ? texts.limitNoRoom : texts.limitMakeRoomLine(hides)}
          </p>
        )}
        {canFocus && (
          <Button
            variant="secondary"
            onClick={() => graph.answerExpansion('focus')}
          >
            {texts.limitFocus}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => graph.answerExpansion('cancel')}
        >
          {texts.limitCancel}
        </Button>
      </div>
    </div>
  );
}
