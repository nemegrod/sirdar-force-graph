// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isColour, written } from '../../src/core/data/colour.js';

describe('a colour', () => {
  it.each(['#abc', '#3e6fa3', 'teal', 'rgb(1, 2, 3)', 'hsl(10 20% 30%)'])(
    'is %s',
    (text) => {
      expect(isColour(text)).toBe(true);
      // The kept answer.
      expect(isColour(text)).toBe(true);
    },
  );

  it.each([
    '',
    'no colour',
    '12',
    'red; background: url(https://example.org/x)',
    'url(https://example.org/x)',
    'URL(https://example.org/x) red',
    'u\\72l(https://example.org/x)',
    'var(--x)',
    'color-mix(in srgb, red, var(--x))',
    'env(x)',
    'attr(data-x)',
    'if(style(--x): red)',
    '<script>',
  ])('is not %s', (text) => {
    expect(isColour(text)).toBe(false);
  });
});

it('is written as the browser has it, and as nothing when it is none', () => {
  expect(written('#f000')).toBe('rgba(255, 0, 0, 0)');
  expect(written('url(https://example.org/x)')).toBe('');
});
