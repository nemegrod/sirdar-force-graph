import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';

interface PopoverProps {
  id: string;
  name: string;
  /** Opens and closes it; a press on it is not outside. */
  button: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A dialog that is not modal, placed by the stylesheet. It takes keyboard focus
 * on its first input and closes on Escape, on a press outside and when focus
 * moves elsewhere. A wheel turn or a resize leaves it open.
 */
export function Popover({ id, name, button, onClose, children }: PopoverProps) {
  const popover = useRef<HTMLDivElement>(null);
  // For the listeners, which are added once.
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    popover.current?.querySelector('input')?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (popover.current?.contains(target) === true ||
        button.current?.contains(target) === true);
    // A press or a focus elsewhere. Not stopped: it does what it would do.
    const outside = ({ target }: Event) => {
      if (!inside(target)) close.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !inside(event.target)) return;
      // The key reaches nothing else.
      event.preventDefault();
      event.stopPropagation();
      button.current?.focus();
      close.current();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [button]);

  return (
    <div
      ref={popover}
      className="sfg-popover"
      id={id}
      role="dialog"
      aria-label={name}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}
