import type { ReactNode } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, GraphState } from '../../core/types.js';
import { Button } from '../ui/Button.js';
import { Card } from '../ui/Card.js';

interface MessageCardProps {
  graph: ForceGraphHandle | null;
  state: GraphState | null;
  texts: GraphTexts;
  /** Omitted: built in; null or false: none; else in its place. */
  message: ReactNode;
}

/**
 * The card in the middle of the graph: the application's message, no nodes, or
 * nothing left to show.
 */
export function MessageCard({
  graph,
  state,
  texts,
  message,
}: MessageCardProps) {
  let content: ReactNode = message;
  if (message === undefined) {
    if (state === null || state.status !== 'ready') return null;
    if (state.message === null) return null;
    content =
      state.message === 'noNodes' ? (
        <p>{texts.noNodes}</p>
      ) : (
        <div className="sfg-message">
          <p>{texts.nothingShown}</p>
          {(state.hidden > 0 || state.removed > 0) && (
            <Button onClick={() => graph?.bringAllBack()}>
              {texts.bringAllBack}
            </Button>
          )}
        </div>
      );
  }
  if (content === null || content === false) return null;
  // An element of the application is a card of its own, with a role of its own,
  // so it stands bare.
  if (
    message !== undefined &&
    typeof message !== 'string' &&
    typeof message !== 'number'
  ) {
    return (
      <div className="sfg-centre sfg-centre-own sfg-centre-message">
        {message}
      </div>
    );
  }
  return (
    <div className="sfg-centre">
      <Card className="sfg-message-card" role="status">
        {content}
      </Card>
    </div>
  );
}
