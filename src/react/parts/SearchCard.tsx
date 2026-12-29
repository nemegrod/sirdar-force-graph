import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { cutLabel } from '../../core/cut-label.js';
import { showsColour } from '../../core/data/forms.js';
import type { GraphTexts } from '../../core/texts.js';
import type {
  ForceGraphHandle,
  GraphNode,
  GraphState,
  NodeState,
} from '../../core/types.js';
import { Button } from '../ui/Button.js';
import { Card } from '../ui/Card.js';
import { IconButton } from '../ui/IconButton.js';
import { Swatch } from '../ui/Swatch.js';

/** The most results that are listed. */
const LIMIT = 50;

/** Stands for the name in a text, so that the name can be set apart. */
const NAME = '\uE000';

const NO_MATCHES = { matches: [], total: 0 } as const;

interface SearchCardProps {
  /** Null until the graph is made. */
  graph: ForceGraphHandle | null;
  state: GraphState | null;
  /** What choosing a result does. */
  onChoose: 'highlight' | 'focus';
  texts: GraphTexts;
  maxLength: number;
}

/**
 * Finds nodes by their labels and search terms. Choosing one highlights it or
 * focuses on it; for a node that is not shown it says why and offers to show it.
 */
export function SearchCard({
  graph,
  state,
  onChoose,
  texts,
  maxLength,
}: SearchCardProps) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  // With 'focus': the chosen node that could not be focused on.
  const [refused, setRefused] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;

  const ready = state !== null && state.status === 'ready' ? state : null;
  // Deferred, so that typing is never held up by the search.
  const searched = useDeferredValue(text);
  const found =
    graph === null || ready === null
      ? NO_MATCHES
      : graph.search(searched, LIMIT);
  const listed =
    ready?.open?.kind === 'search' &&
    searched.trim() !== '' &&
    text.trim() !== '';
  const expanded = listed && found.matches.length > 0;
  const current = Math.min(active, found.matches.length - 1);

  // The option of the keyboard stays in sight. Only the list scrolls.
  useEffect(() => {
    const box = list.current;
    const option = box?.children[current];
    if (!expanded || !box || !(option instanceof HTMLElement)) return;
    const bottom = option.offsetTop + option.offsetHeight;
    if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
    else if (bottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = bottom - box.clientHeight;
    }
  }, [expanded, current, searched]);

  // After "Show it" with 'focus' the button is gone, and the graph, which moves
  // keyboard focus to a node that it centres, has none to move it to.
  const shownByUs = useRef<string | null>(null);
  useEffect(() => {
    const node = shownByUs.current;
    // Given up when another node is chosen than the one asked for.
    if (ready?.selection?.id !== node) shownByUs.current = null;
    if (node === null || ready?.focus?.node.id !== node) return;
    shownByUs.current = null;
    if (document.activeElement === document.body) graph?.takeFocus();
  });

  // The graph tells its state a turn later, so keys ask it what is open now.
  const isOpen = () => graph?.state().open?.kind === 'search';
  const openFor = (value: string) => {
    if (value.trim() === '') graph?.close('search');
    else graph?.open({ kind: 'search' });
  };

  const change = (value: string) => {
    setText(value);
    setActive(0);
    setRefused(null);
    openFor(value);
    if (value === '') graph?.highlight(null);
  };

  const choose = (node: string) => {
    if (graph === null) return;
    // The list closes and must not take the focus with it.
    input.current?.focus();
    graph.close('search');
    graph.select(node);
    if (onChoose === 'highlight') {
      graph.highlight(node);
      graph.centre(node);
    } else if (graph.node(node)?.unavailable.focus === null) {
      setRefused(null);
      graph.focus(node);
    } else {
      setRefused(node);
    }
  };

  // A list that was closed opens on its first row, however it was closed.
  const reopen = () => {
    if (isOpen()) return;
    openFor(text);
    setActive(0);
  };

  const keyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || graph === null) return;
    // Typed faster than searched: what is in the field counts.
    const now = searched === text ? found : graph.search(text, LIMIT);
    const open = isOpen() && text.trim() !== '';
    const count = open ? now.matches.length : 0;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count === 0) {
        reopen();
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (count === 0) return;
      const node = now.matches[searched === text ? current : 0];
      if (node !== undefined) choose(node.id);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (open) graph.close('search');
      else if (text !== '') change('');
    }
  };

  const blur = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      graph?.close('search');
    }
  };

  const chosen =
    onChoose === 'highlight'
      ? (ready?.highlight?.id ?? null)
      : refused !== null && ready?.selection?.id === refused
        ? refused
        : null;
  const away = listed || chosen === null ? null : (graph?.node(chosen) ?? null);

  return (
    <section className="sfg-search" aria-label={texts.searchName} onBlur={blur}>
      <Card className="sfg-floating">
        {/* Always there, so that a screen reader hears what is put into it. */}
        <div aria-live="polite">
          {listed && found.matches.length === 0 && (
            <p className="sfg-search-none">{texts.noMatches}</p>
          )}
          {away !== null && !away.shown && (
            <NotShown
              node={away}
              texts={texts}
              maxLength={maxLength}
              onShow={() => {
                if (onChoose === 'focus') shownByUs.current = away.node.id;
                graph?.show(away.node.id, { focus: onChoose === 'focus' });
              }}
            />
          )}
        </div>
        <div className="sfg-search-results" hidden={!expanded}>
          <ul
            className="sfg-search-list"
            id={listId}
            ref={list}
            role="listbox"
            aria-label={texts.searchResults}
            // Takes focus from a press on its scrollbar; not a tab stop.
            tabIndex={-1}
            onKeyDown={keyDown}
          >
            {expanded &&
              found.matches.map((node, index) => {
                const about = graph!.node(node.id);
                const label = node.label || node.id;
                const reason = about?.reasons[0];
                const color = about?.color ?? null;
                const picture = hasPicture(node);
                return (
                  <li
                    key={node.id}
                    id={optionId(index)}
                    className="sfg-result"
                    role="option"
                    aria-selected={index === current}
                    title={label}
                    onMouseMove={() => setActive(index)}
                    // The field keeps the focus, so the list stays to the click.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(node.id)}
                  >
                    <Swatch
                      color={
                        // As the picture has it, without its transparency.
                        picture && color !== null
                          ? `rgb(from ${color} r g b / 1)`
                          : color
                      }
                      // It is not drawn on a picture.
                      pattern={picture ? 'none' : (about?.pattern ?? 'none')}
                      empty={
                        picture && (color === null || !showsColour(node.shape))
                      }
                    />
                    <div className="sfg-result-text">
                      <div className="sfg-result-line">
                        <span className="sfg-result-label">{label}</span>{' '}
                        {node.caption ? (
                          <span className="sfg-result-caption">
                            {node.caption}
                          </span>
                        ) : null}
                      </div>
                      {reason !== undefined && (
                        <>
                          {' '}
                          <span className="sfg-pill">{reason.text}</span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
          {found.total > found.matches.length && (
            <p className="sfg-search-more">
              {texts.moreResults(found.total - found.matches.length)}
            </p>
          )}
        </div>
        <div className="sfg-search-field">
          <input
            ref={input}
            className="sfg-input"
            type="text"
            role="combobox"
            aria-label={texts.searchNodes}
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-activedescendant={expanded ? optionId(current) : undefined}
            placeholder={texts.searchNodes}
            autoComplete="off"
            spellCheck={false}
            disabled={ready === null}
            value={text}
            onChange={(event) => change(event.target.value)}
            onClick={reopen}
            onKeyDown={keyDown}
          />
          <IconButton
            icon="x-lg"
            name={texts.clearSearch}
            inField
            unavailable={ready === null || text === ''}
            onClick={() => {
              change('');
              input.current?.focus();
            }}
          />
        </div>
        {ready !== null && (
          <p className="sfg-search-counts">
            {texts.shownCounts(
              ready.nodes.shown,
              ready.nodes.all,
              ready.links.shown,
              ready.links.all,
            )}
          </p>
        )}
      </Card>
    </section>
  );
}

/** Its colours are its own, so the swatch would show one that it lacks. */
function hasPicture({ shape }: GraphNode): boolean {
  return typeof shape === 'object' && (shape?.drawing ?? null) !== null;
}

interface NotShownProps {
  node: NodeState;
  texts: GraphTexts;
  maxLength: number;
  onShow: () => void;
}

/** Why the chosen node is not shown, and "Show it" where that can act. */
function NotShown({ node, texts, maxLength, onShow }: NotShownProps) {
  const label = node.node.label || node.node.id;
  const removed = node.reasons[0]?.kind === 'removed';
  const [before, after] = (removed ? texts.isRemoved : texts.isNotShown)(
    NAME,
  ).split(NAME);
  return (
    <div className="sfg-search-hidden">
      <p title={label}>
        {before}
        {after !== undefined && (
          // Only a long name is cut, as a block, so the words after it show.
          <bdi
            className={
              cutLabel(label, maxLength) === label
                ? undefined
                : 'sfg-search-name'
            }
          >
            {label}
          </bdi>
        )}
        {after}
      </p>
      {!removed && (
        <ul>
          {node.reasons.map(({ kind, text }, index) => (
            <li key={`${kind} ${index}`}>{text}</li>
          ))}
        </ul>
      )}
      {node.canShow && (
        <Button variant="secondary" onClick={onShow}>
          {texts.showIt}
        </Button>
      )}
    </div>
  );
}
