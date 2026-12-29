import { useLayoutEffect, useRef } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { Insets } from '../../core/types.js';

/** The room above the free region, and the least below it. */
const TOP_MARGIN = 12;
const BOTTOM_MARGIN = 24;

interface GestureHintProps {
  texts: GraphTexts;
  insets: Insets | undefined;
  /** What the parts over the graph take at the bottom, inside the insets. */
  roomBelow: number;
}

/**
 * The note in the middle of the 3D graph until its first use: how the pointer is
 * used on it. It takes no pointer and no focus, and the description of the graph
 * says what the keys do.
 */
export function GestureHint({ texts, insets, roomBelow }: GestureHintProps) {
  const element = useRef<HTMLDivElement>(null);
  // Only when it appears, so that it does not move while it is read.
  useLayoutEffect(() => {
    const top = (insets?.top ?? 0) + TOP_MARGIN;
    const bottom = (insets?.bottom ?? 0) + Math.max(roomBelow, BOTTOM_MARGIN);
    const offset = (top - bottom) / 2;
    element.current?.style.setProperty('--sfgi-hint-offset', `${offset}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="sfg-gesture-hint" aria-hidden="true" ref={element}>
      {texts.gestures.map((line, index) => (
        <div key={index}>{line}</div>
      ))}
    </div>
  );
}
