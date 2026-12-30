import type { Ref } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, GraphState } from '../../core/types.js';
import { Button } from '../ui/Button.js';
import { Card } from '../ui/Card.js';
import { FocusBar } from './FocusBar.js';

interface StatusRowProps {
  graph: ForceGraphHandle | null;
  state: GraphState | null;
  texts: GraphTexts;
  maxLength: number;
  /** Receives the card, only while there is one. */
  cardRef: Ref<HTMLElement>;
}

/**
 * What is focused on, how many nodes a limit leaves out, what is hidden and
 * removed, and the notices, in a card that is there only while it has something
 * to say.
 */
export function StatusRow({
  graph,
  state,
  texts,
  maxLength,
  cardRef,
}: StatusRowProps) {
  const ready = state !== null && state.status === 'ready' ? state : null;
  const away = ready !== null && (ready.hidden > 0 || ready.removed > 0);
  const limit = ready?.limit ?? null;
  const cut = ready !== null && limit !== null && limit.over > 0;
  const messages =
    ready !== null && (ready.focus !== null || ready.notice !== null);
  // The live region stays: a screen reader announces what is put into a region
  // it knows, not a region that arrives with its text.
  return (
    <div className="sfg-status" aria-live="polite">
      {ready !== null && (messages || away || cut) && (
        <section
          className="sfg-status-region"
          aria-label={texts.statusName}
          ref={cardRef}
        >
          <Card className="sfg-floating sfg-status-card">
            <div className="sfg-status-row">
              {messages && graph !== null && (
                <FocusBar
                  graph={graph}
                  state={ready}
                  texts={texts}
                  maxLength={maxLength}
                />
              )}
              {(away || cut) && (
                <div className="sfg-status-end">
                  <div
                    className={
                      cut ? 'sfg-status-counts is-cut' : 'sfg-status-counts'
                    }
                    aria-atomic="true"
                  >
                    {cut && (
                      <>
                        <span className="sfg-pill">
                          {texts.limitCount(
                            ready.nodes.shown,
                            ready.nodes.shown + limit.over,
                          )}
                        </span>{' '}
                      </>
                    )}
                    {ready.hidden > 0 && (
                      <span className="sfg-pill">
                        {texts.hiddenCount(ready.hidden)}
                      </span>
                    )}{' '}
                    {ready.removed > 0 && (
                      <span className="sfg-pill">
                        {texts.removedCount(ready.removed)}
                      </span>
                    )}
                  </div>
                  {away && (
                    <Button
                      variant="secondary"
                      onClick={() => graph?.bringAllBack()}
                    >
                      {texts.bringAllBack}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
