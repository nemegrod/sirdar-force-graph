/** Stands in for `Image`, since jsdom loads no picture: a test says how it ends. */
import { vi } from 'vitest';

export class FakeImage {
  static made: FakeImage[] = [];
  src = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeImage.made.push(this);
  }
}

/** The addresses asked for since then, one for each `Image`. */
export function fakeImages() {
  FakeImage.made = [];
  vi.stubGlobal('Image', FakeImage);
  const of = (src: string) => FakeImage.made.find((each) => each.src === src)!;
  return {
    asked: () => FakeImage.made.map(({ src }) => src),
    load: (src: string) => of(src).onload?.(),
    fail: (src: string) => of(src).onerror?.(),
  };
}
