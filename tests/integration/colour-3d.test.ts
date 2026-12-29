/** What the 3D graph makes of a CSS colour. */
import { afterEach, expect, it, vi } from 'vitest';
import { Colours } from '../../src/3d/colour.js';

const host = document.createElement('div');
document.body.append(host);

afterEach(() => vi.restoreAllMocks());

const near = (colour: readonly number[], ...bytes: number[]) =>
  bytes.forEach((byte, at) => expect(colour[at]! * 255).toBeCloseTo(byte, 0));

it('reads hex itself and asks the browser for other notations', () => {
  const colours = new Colours(host);
  expect(colours.rgbOf('#fff')).toEqual([1, 1, 1]);
  near(colours.rgbOf('#3e6fa3'), 62, 111, 163);
  near(colours.rgbOf('teal'), 0, 128, 128);
  near(colours.rgbOf('hsl(0, 100%, 50%)'), 255, 0, 0);
  expect(colours.rgbOf('no colour')).toEqual([0, 0, 0]);
  expect(colours.rgbOf('')).toEqual([0, 0, 0]);
  expect(host.childElementCount).toBe(0);
});

it('mixes a colour that is not solid over the background', () => {
  const colours = new Colours(host);
  near(colours.rgbOf('rgba(0, 0, 0, 0.5)'), 127.5, 127.5, 127.5);
  expect(colours.setBackground('#000')).toEqual([0, 0, 0]);
  near(colours.rgbOf('rgba(255, 0, 0, 0.5)'), 127.5, 0, 0);
  near(colours.opaqueOf('rgba(255, 0, 0, 0.5)'), 255, 0, 0);
  near(colours.opaqueOf('transparent'), 0, 0, 0);
});

it('paints a pixel where the browser answers in another notation', () => {
  const colours = new Colours(host);
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    color: 'oklch(0.6 0.1 200)',
  } as CSSStyleDeclaration);
  const context = {
    fillStyle: '',
    fillRect: vi.fn(),
    getImageData: () => ({ data: [10, 20, 30, 255] }),
  };
  const asked = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as null);
  near(colours.rgbOf('teal'), 10, 20, 30);
  expect(context.fillStyle).toBe('oklch(0.6 0.1 200)');

  // Kept: the browser is asked once for a text.
  colours.rgbOf('teal');
  expect(asked).toHaveBeenCalledTimes(1);
});
