import { useEffect, useId, useRef, useState } from 'react';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** `final` is false while the slider is still moving. */
  onChange: (value: number, final: boolean) => void;
}

/** A range input with its value beside the label. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: SliderProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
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
    const commit = () => latest.current(Number(element.value), true);
    element.addEventListener('change', commit);
    return () => element.removeEventListener('change', commit);
  }, []);

  return (
    <div className="sfg-slider">
      <div className="sfg-slider-header">
        <label htmlFor={id}>{label}</label>
        {/* The slider says its value itself. */}
        <span className="sfg-slider-value" aria-hidden="true">
          {shown}
        </span>
      </div>
      <input
        id={id}
        ref={input}
        className="sfg-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={(event) => {
          const next = Number(event.target.value);
          setHeld(next);
          onChange(next, false);
        }}
      />
    </div>
  );
}
