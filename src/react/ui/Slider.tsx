import { useEffect, useId, useRef, useState } from 'react';
import { lastStep, stepOf, valueAt } from '../../core/slider-steps.js';
import type { SliderRange } from '../../core/types.js';

interface SliderProps {
  label: string;
  /** The value as the graph has it now, also before it has told of it. */
  read: () => number;
  range: SliderRange;
  /** How a value is told, to the eye and to assistive technology. */
  text: (value: number) => string;
  /** `final` is false while the slider is still moving. */
  onChange: (value: number, final: boolean) => void;
  /** `onChange` hears of the final value only. */
  onRelease?: boolean;
}

/**
 * A range input with its value beside the label. The input counts the stops of
 * the range, so that both ends and 1x are reached whatever the numbers are.
 */
export function Slider({
  label,
  read,
  range,
  text,
  onChange,
  onRelease = false,
}: SliderProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // Where the thumb is while the graph has not been given that. A new object
  // each time, so that every move renders and reads what the graph made of it:
  // the graph itself tells a turn later, and may have taken another value.
  const [moved, setMoved] = useState<{ to: number | null }>({ to: null });
  const valueOf = (element: HTMLInputElement) =>
    valueAt(Number(element.value), range);
  const commit = () => {
    if (input.current !== null) onChange(valueOf(input.current), true);
    setMoved({ to: null });
  };
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  const value = read();
  const shown = moved.to ?? value;

  // React's `onChange` is the input event. The native `change` event, on release
  // and after a key press, says that the value is final.
  useEffect(() => {
    const element = input.current;
    if (element === null) return;
    const changed = () => latest.current();
    element.addEventListener('change', changed);
    return () => element.removeEventListener('change', changed);
  }, []);

  return (
    <div className="sfg-slider">
      <div className="sfg-slider-header">
        <label htmlFor={id}>{label}</label>
        {/* The slider says its value itself. */}
        <span className="sfg-slider-value" aria-hidden="true">
          {text(shown)}
        </span>
      </div>
      <input
        id={id}
        ref={input}
        className="sfg-range"
        type="range"
        min={0}
        max={lastStep(range)}
        step={1}
        value={stepOf(shown, range)}
        aria-valuetext={text(shown)}
        onChange={(event) => {
          const next = valueOf(event.target);
          // Back where it was, the value may lie between two stops.
          const back = stepOf(next, range) === stepOf(value, range);
          setMoved({ to: onRelease && !back ? next : null });
          if (!onRelease) onChange(next, false);
        }}
      />
    </div>
  );
}
