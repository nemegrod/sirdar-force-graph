import { cutLabel } from '../../core/cut-label.js';
import type { GraphTexts } from '../../core/texts.js';
import type {
  ForceGraphHandle,
  GraphNotice,
  GraphState,
} from '../../core/types.js';
import { IconButton } from '../ui/IconButton.js';

/** Stands for the name in a text, so that the name can be set apart. */
const NAME = '\uE000';

const ROOT_AWAY = {
  removed: 'rootRemoved',
  hidden: 'rootHidden',
  filtered: 'rootFiltered',
} as const;

function noticeText(notice: GraphNotice, texts: GraphTexts): string {
  if (notice.kind === 'nothingToCollapse') return texts.nothingToCollapseNotice;
  if (notice.kind === 'selectionFull') {
    return texts.selectionFullNotice(notice.max);
  }
  return notice.away === 0
    ? texts.allShownNotice
    : texts.neighboursAwayNotice(notice.away);
}

interface FocusBarProps {
  graph: ForceGraphHandle;
  state: GraphState;
  texts: GraphTexts;
  maxLength: number;
}

/**
 * Says what the view is focused on and leads back to the full graph, and shows
 * for a while why an action changed nothing.
 */
export function FocusBar({ graph, state, texts, maxLength }: FocusBarProps) {
  const { focus, notice } = state;
  const label = focus === null ? '' : (focus.node.label ?? focus.node.id);
  const short = cutLabel(label, maxLength);
  // A text without the marker is shown as it is, without the name.
  const [before, after] = texts.focusedOn(NAME).split(NAME);
  return (
    <div className="sfg-status-messages">
      {focus !== null && (
        <p aria-atomic="true">
          {before}
          {/* Never wrapped apart: the cross stays after the name. */}
          <span className="sfg-focus-subject">
            {after !== undefined &&
              (short === label ? (
                <strong>
                  <bdi>{label}</bdi>
                </strong>
              ) : (
                // Cut for the eye; whole in the tooltip and for a reader.
                <strong title={label}>
                  <bdi aria-hidden="true">{short}</bdi>
                  <span className="sfg-visually-hidden">{label}</span>
                </strong>
              ))}
            {after}
            <IconButton
              icon="x-lg"
              name={texts.showFullGraph}
              onClick={graph.showFullGraph}
            />
          </span>
          {focus.away !== null && (
            <>
              {' '}
              <span className="sfg-focus-note">
                {texts[ROOT_AWAY[focus.away]]}
              </span>
            </>
          )}
          {!focus.hasNeighbours && (
            <>
              {' '}
              <span className="sfg-focus-note">{texts.rootAlone}</span>
            </>
          )}
          {focus.filteredMembers > 0 && (
            <>
              {' '}
              <span className="sfg-focus-note">
                {texts.membersFiltered(focus.filteredMembers)}
              </span>
            </>
          )}
        </p>
      )}
      {notice !== null && (
        // A new element each time, so that the same text is read again.
        <p key={notice.seq} aria-atomic="true">
          {noticeText(notice, texts)}
        </p>
      )}
    </div>
  );
}
