import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/settings.js';
import { lastStep, stepOf, valueAt } from '../../src/core/slider-steps.js';
import type { SliderRange } from '../../src/core/index.js';

const stops = (range: SliderRange) =>
  Array.from({ length: lastStep(range) + 1 }, (_, i) => valueAt(i, range));
const range = { min: 35, normal: 100, max: 400, step: 50 };
const nearest = (value: number, of: SliderRange = range) =>
  valueAt(stepOf(value, of), of);

it('counts the steps from the normal value, and reaches both ends', () => {
  expect(stops(range)).toEqual([35, 50, 100, 150, 200, 250, 300, 350, 400]);
  expect(stops({ ...range, max: 180 })).toEqual([35, 50, 100, 150, 180]);
  expect(stops({ min: 5, normal: 5, max: 9, step: 10 })).toEqual([5, 9]);
  expect([valueAt(-1, range), valueAt(99, range)]).toEqual([35, 400]);
});

it('finds the nearest stop, of two as near the greater', () => {
  const values = [-9, 35, 42, 43, 74, 75, 100, 124, 125, 380, 9999];
  expect(values.map((value) => nearest(value))).toEqual([
    35, 35, 35, 50, 50, 100, 100, 100, 150, 400, 400,
  ]);
  const short = { ...range, max: 180 };
  expect([164, 165].map((value) => nearest(value, short))).toEqual([150, 180]);
  stops(short).forEach((value, stop) =>
    expect(stepOf(value, short)).toBe(stop),
  );
});

it('has no stop twice with steps that a computer cannot hold', () => {
  const tenths = { min: 0.1, normal: 0.3, max: 0.7, step: 0.1 };
  expect(stops(tenths)).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
  stops(tenths).forEach((value, stop) =>
    expect(stepOf(value, tenths)).toBe(stop),
  );
});

it('has even steps from end to end by default', () => {
  const { linkDistance, repulsion } = DEFAULT_SETTINGS.sliders;
  for (const each of [linkDistance, repulsion]) {
    const { min, max, step } = each;
    expect(stops(each)).toEqual(
      Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step),
    );
  }
});
