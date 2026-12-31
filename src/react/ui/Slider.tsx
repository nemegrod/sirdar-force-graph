import { useEffect, useId, useRef, useState } from 'react';
import { lastStep, stepOf, valueAt } from '../../core/slider-steps.js';
import type { SliderRange } from '../../core/types.js';

interface SliderProps {
  label: string;
  value: number;
  range: SliderRange;
  /** How a value is told, to the eye and to assistive technology. */
  text: (value: number) => string;
  /** `final` is false while the slider is still moving. */
  onChange: (value: number, final: boolean) => void;
}

/**
 * A range input with its value beside the label. The input counts the stops of
 * the range, so that both ends and 1x are reached whatever the numbers are.
 */
export function Slider({ label, value, range, text, onChange }: SliderProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const valueOf = (element: HTMLInputElement) =>
    valueAt(Number(element.value), range);
  const commit = () => {
    if (input.current !== null) onChange(valueOf(input.current), true);
  };
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  // The graph tells its state a turn later, so the value under the pointer is
  // held here until the state has it.
  const [held, setHeld] = useState<number | null>(null);
  if (held === value) setHeld(null);
  const shown = held ?? value;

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
          setHeld(back ? null : next);
          onChange(next, false);
        }}
      />
    </div>
  );
}
