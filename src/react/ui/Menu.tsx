import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { Icon } from './Icon.js';
import { Tooltip, useTooltip } from './Tooltip.js';
import { showOnTop } from './top-layer.js';

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** A second, muted line. */
  readonly description?: string;
  /** Not drawn: a tooltip beside the row. Instead of `description`. */
  readonly hint?: string;
  /** Given: a choice among others, marked when true; else an action. */
  readonly checked?: boolean;
  /** The key that does the same elsewhere, shown only: not part of the name. */
  readonly keyHint?: string;
  /** Muted and focusable; choosing it does nothing and leaves the menu open. */
  readonly unavailable?: boolean;
  readonly dividerBefore?: boolean;
  readonly onChoose: () => void;
}

/** Where a menu opens, in window coordinates: at a point or over a box. */
export type MenuAnchor =
  | { readonly kind: 'point'; readonly at: Point }
  | { readonly kind: 'above'; readonly box: DOMRect };

const ROWS = '[role^="menuitem"]';

interface MenuProps {
  name: string;
  heading?: string;
  /** The heading names the menu's content and is no name of a thing. */
  sectionHeading?: boolean;
  /** In px. */
  width: number;
  items: readonly MenuItem[];
  anchor: MenuAnchor;
  /** Elements that handle a press themselves. */
  notOutside: readonly RefObject<Element | null>[];
  onClose: () => void;
}

/**
 * The top left corner of a menu: at the point, or to the left of it or above it
 * where the menu would cross the right or bottom edge; or over the box, right
 * edges level. In the window in any case.
 */
export function placeMenu(
  anchor: MenuAnchor,
  menu: Size,
  viewport: Size,
): Point {
  const inside = (start: number, size: number, room: number) =>
    Math.max(0, Math.min(start, room - size));
  const flip = (from: number, size: number, room: number) =>
    from + size > room ? from - size : from;
  const start =
    anchor.kind === 'point'
      ? {
          x: flip(anchor.at.x, menu.width, viewport.width),
          y: flip(anchor.at.y, menu.height, viewport.height),
        }
      : {
          x: anchor.box.right - menu.width,
          y: anchor.box.top - menu.height,
        };
  return {
    x: inside(start.x, menu.width, viewport.width),
    y: inside(start.y, menu.height, viewport.height),
  };
}

/**
 * A menu over the page. It takes keyboard focus while open and gives it back to
 * the element that had it.
 */
export function Menu({
  name,
  heading,
  sectionHeading = false,
  width,
  items,
  anchor,
  notOutside,
  onClose,
}: MenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const [before] = useState(() => document.activeElement);
  const id = useId();

  const giveBack = () => {
    if (
      (before instanceof HTMLElement || before instanceof SVGElement) &&
      before.isConnected
    ) {
      before.focus({ preventScroll: true });
    }
  };
  const close = () => {
    giveBack();
    onClose();
  };
  // For the listeners, which are added once.
  const latest = useRef({ close, giveBack, notOutside });
  useLayoutEffect(() => {
    latest.current = { close, giveBack, notOutside };
  });

  // Placed once, before the first paint; it does not follow anything.
  useLayoutEffect(() => {
    const element = menu.current;
    if (element === null) return;
    element.style.width = `${width}px`;
    // Before it is measured and takes focus: until shown it has no box.
    showOnTop(element);
    const { x, y } = placeMenu(
      anchor,
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    // The current choice, else the first row.
    (
      element.querySelector<HTMLElement>('[aria-checked="true"]') ??
      element.querySelector<HTMLElement>(ROWS)
    )?.focus({ preventScroll: true });
    // Closed from outside, with focus still here.
    return () => {
      if (element.contains(document.activeElement)) latest.current.giveBack();
    };
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const inMenu = (target: EventTarget | null) =>
      target instanceof Node && menu.current?.contains(target) === true;
    const press = ({ target }: Event) => {
      const handled = latest.current.notOutside.some(
        ({ current }) => target instanceof Node && current?.contains(target),
      );
      if (!inMenu(target) && !handled) latest.current.close();
    };
    const wheel = ({ target }: Event) => {
      if (!inMenu(target)) latest.current.close();
    };
    const resize = () => latest.current.close();
    // The capture phase also sees the blur of every element.
    const blur = ({ target }: Event) => {
      if (target === window) latest.current.close();
    };
    const listeners = [
      ['pointerdown', press],
      ['wheel', wheel],
      ['resize', resize],
      ['blur', blur],
    ] as const;
    for (const [type, listener] of listeners) {
      window.addEventListener(type, listener, true);
    }
    return () => {
      for (const [type, listener] of listeners) {
        window.removeEventListener(type, listener, true);
      }
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys of the menu reach nothing else.
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close();
      return;
    }
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(ROWS)];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % rows.length,
      ArrowUp: (at + rows.length - 1) % rows.length,
      Home: 0,
      End: rows.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    rows[next]?.focus();
  };

  return (
    <div
      ref={menu}
      className="sfg-menu"
      role="menu"
      aria-label={name}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {heading !== undefined && (
        <div
          className={`sfg-menu-heading${sectionHeading ? ' sfg-section-label' : ''}`}
          role="presentation"
        >
          {heading}
        </div>
      )}
      {items.map((item) => (
        <Fragment key={item.id}>
          {item.dividerBefore === true && (
            <div className="sfg-menu-divider" role="separator" />
          )}
          <MenuRow
            id={`${id}-${item.id}`}
            item={item}
            onPress={() => {
              if (item.unavailable === true) return;
              close();
              item.onChoose();
            }}
          />
        </Fragment>
      ))}
    </div>
  );
}

interface MenuRowProps {
  id: string;
  item: MenuItem;
  onPress: () => void;
}

/** One row: a choice with its check mark, an action, or one with a second line. */
function MenuRow({ id, item, onPress }: MenuRowProps) {
  const { label, description, hint, keyHint, checked } = item;
  const { at, on } = useTooltip(false);
  // With a second text, the label alone names the row.
  const second = description ?? hint;
  const labelId = `${id}-label`;
  const secondId = `${id}-description`;
  const labelled = (
    <span className="sfg-menu-label" id={labelId}>
      {label}
    </span>
  );
  return (
    <>
      <button
        {...(hint === undefined ? {} : on)}
        type="button"
        className="sfg-menu-item"
        role={checked === undefined ? 'menuitem' : 'menuitemradio'}
        aria-checked={checked}
        aria-disabled={item.unavailable === true || undefined}
        aria-labelledby={second === undefined ? undefined : labelId}
        aria-describedby={second === undefined ? undefined : secondId}
        tabIndex={-1}
        onClick={() => {
          if (hint !== undefined) on.onClick();
          onPress();
        }}
      >
        {description !== undefined ? (
          <>
            <span className="sfg-menu-row">
              {labelled}
              {keyHint !== undefined && (
                <span className="sfg-menu-key" aria-hidden="true">
                  {keyHint}
                </span>
              )}
            </span>
            <span className="sfg-menu-description" id={secondId}>
              {description}
            </span>
          </>
        ) : (
          <span className="sfg-menu-choice">
            {checked !== undefined && (
              <span className="sfg-menu-check">
                {checked && <Icon name="check-lg" />}
              </span>
            )}
            {labelled}
          </span>
        )}
        {hint !== undefined && (
          <span id={secondId} hidden>
            {hint}
          </span>
        )}
      </button>
      {at !== null && hint !== undefined && (
        <Tooltip at={at} side="beside">
          {hint}
        </Tooltip>
      )}
    </>
  );
}
