import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { showOnTop } from './top-layer.js';

/** How long the pointer rests on a control before its name shows. */
const DELAY = 300;
/** Between the control and its tooltip. */
const GAP = 4;

/** To be spread over the element that the tooltip names. */
interface TooltipHandlers {
  onPointerEnter: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onClick: () => void;
  onFocus: (event: FocusEvent<Element>) => void;
  onBlur: () => void;
}

export interface Named {
  readonly box: DOMRect;
  /** The element of the graph, whose variables the tooltip follows. */
  readonly root: Element;
}

const named = (element: Element): Named => ({
  box: element.getBoundingClientRect(),
  root: element.closest('.sfg') ?? document.body,
});

export interface TooltipHost {
  /** The element while its tooltip shows. */
  at: Named | null;
  on: TooltipHandlers;
}

/**
 * When the tooltip of a control shows: after the pointer has come to rest, and
 * at once on keyboard focus. It goes when either leaves, on a press and on
 * Escape, and does not show while `blocked`. A finger does not rest on a
 * control, so it opens none.
 */
export function useTooltip(blocked: boolean): TooltipHost {
  const [at, setAt] = useState<Named | null>(null);
  const timer = useRef<number>(undefined);
  /** A press under the pointer keeps it away until the pointer leaves. */
  const pressed = useRef(false);

  const hide = () => {
    window.clearTimeout(timer.current);
    setAt(null);
  };
  const rest = ({ currentTarget, pointerType }: PointerEvent<Element>) => {
    if (pointerType === 'touch' || pressed.current || at !== null) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAt(named(currentTarget)), DELAY);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const shown = at !== null && !blocked;
  // Not stopped: Escape also does what it does where the focus is.
  useEffect(() => {
    if (!shown) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAt(null);
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [shown]);

  return {
    at: blocked ? null : at,
    on: {
      onPointerEnter: rest,
      onPointerMove: rest,
      onPointerLeave: () => {
        pressed.current = false;
        hide();
      },
      onPointerDown: () => {
        pressed.current = true;
        hide();
      },
      onClick: hide,
      onFocus: ({ currentTarget }) => {
        if (currentTarget.matches(':focus-visible')) {
          setAt(named(currentTarget));
        }
      },
      onBlur: hide,
    },
  };
}

interface TooltipProps {
  /** The element it names. */
  at: Named;
  side: 'above' | 'beside';
  children: ReactNode;
}

/**
 * The name of a control, over the page and inside the window: centred above the
 * box, or beside it at the left, at the right where there is no room.
 */
export function Tooltip({ at: { box, root }, side, children }: TooltipProps) {
  const tooltip = useRef<HTMLDivElement>(null);

  // Declared first: it has a box only once it is shown.
  useLayoutEffect(() => {
    if (tooltip.current !== null) showOnTop(tooltip.current);
  }, []);

  // Placed before the first paint.
  useLayoutEffect(() => {
    const element = tooltip.current;
    if (element === null) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const inside = (start: number, size: number, room: number) =>
      Math.max(0, Math.min(start, room - size));
    let x = box.left + (box.width - width) / 2;
    let y = box.top - GAP - height;
    if (side === 'beside') {
      x = box.left - GAP - width;
      if (x < 0) x = box.right + GAP;
      y = box.top + (box.height - height) / 2;
    }
    element.style.left = `${inside(x, width, window.innerWidth)}px`;
    element.style.top = `${inside(y, height, window.innerHeight)}px`;
  });

  // Out of the text and the live regions around the control, and still inside
  // the graph.
  return createPortal(
    <div className="sfg-control-tooltip" role="tooltip" ref={tooltip}>
      {children}
    </div>,
    root,
  );
}
