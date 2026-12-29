import { describe, expect, it } from 'vitest';
import { placeMenu } from '../../src/react/ui/Menu.js';

const window_ = { width: 1280, height: 720 };
const menu = { width: 180, height: 80 };
const at = (x: number, y: number) =>
  placeMenu({ kind: 'point', at: { x, y } }, menu, window_);

describe('where a menu opens', () => {
  it('has its top left corner at the pointer', () => {
    expect(at(300, 200)).toEqual({ x: 300, y: 200 });
  });

  it('opens left of or above the pointer at the right and bottom edges', () => {
    expect(at(1270, 200)).toEqual({ x: 1090, y: 200 });
    expect(at(300, 710)).toEqual({ x: 300, y: 630 });
    expect(at(1270, 710)).toEqual({ x: 1090, y: 630 });
  });

  it('stands over its button, the right edges level', () => {
    const box = { top: 660, right: 1260 } as DOMRect;
    expect(placeMenu({ kind: 'above', box }, menu, window_)).toEqual({
      x: 1080,
      y: 580,
    });
  });
});
