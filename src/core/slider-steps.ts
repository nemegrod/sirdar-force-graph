/*
 * The stops of a slider: its two ends, 1x, which is `normal`, and every whole
 * number of steps from there between the ends. The view and the slider count
 * them alike.
 */
import type { SliderRange } from './types.js';

/** Keeps a step such as 0.1 from making a second stop beside an end. */
const TINY = 1e-6;

const stepsBelow = ({ min, normal, step }: SliderRange) =>
  Math.ceil((normal - min) / step - TINY);

/** The number of the last stop; the first, `min`, is 0. */
export function lastStep(range: SliderRange): number {
  const { normal, max, step } = range;
  return stepsBelow(range) + Math.ceil((max - normal) / step - TINY);
}

/** The value of a stop; a number below 0 or above the last gives the end. */
export function valueAt(step: number, range: SliderRange): number {
  if (step <= 0) return range.min;
  if (step >= lastStep(range)) return range.max;
  const value = range.normal + (step - stepsBelow(range)) * range.step;
  // No 0.30000000000000004.
  return Number(value.toPrecision(12));
}

/** The number of the stop nearest to a value; of two as near, the greater. */
export function stepOf(value: number, range: SliderRange): number {
  const { min, normal, max, step } = range;
  const within = Math.min(max, Math.max(min, value));
  const last = lastStep(range);
  const below = Math.floor((within - normal) / step + TINY) + stepsBelow(range);
  const [low, high] = [below, below + 1].map((stop) =>
    Math.min(last, Math.max(0, stop)),
  ) as [number, number];
  const away = (stop: number) => Math.abs(valueAt(stop, range) - within);
  return away(high) <= away(low) ? high : low;
}
