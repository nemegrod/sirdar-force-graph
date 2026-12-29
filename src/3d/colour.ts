/*
 * What a CSS colour is on screen. The browser is asked for every notation but
 * the plain hex one.
 */
import type { Rgb } from './lines.js';

const WHITE: Rgb = [1, 1, 1];

/** A colour with what covers its ground, all from 0 to 1. */
type Rgba = readonly [...rgb: Rgb, alpha: number];

const BLACK: Rgba = [0, 0, 0, 1];

export class Colours {
  private readonly host: HTMLElement;
  private readonly kept = new Map<string, Rgb>();
  private readonly opaque = new Map<string, Rgb>();
  private background: Rgb = WHITE;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  /** The ground of every colour that is not solid; forgets what was kept. */
  setBackground(text: string): Rgb {
    this.opaque.clear();
    this.kept.clear();
    this.background = WHITE;
    this.background = this.rgbOf(text);
    this.kept.clear();
    return this.background;
  }

  /** Black when the text is no colour: a line is then still seen. */
  rgbOf(text: string): Rgb {
    let colour = this.kept.get(text);
    if (colour === undefined) {
      const [r, g, b, alpha] = this.read(text);
      const mix = (value: number, at: 0 | 1 | 2) =>
        this.background[at] + (value - this.background[at]) * alpha;
      colour = alpha === 1 ? [r, g, b] : [mix(r, 0), mix(g, 1), mix(b, 2)];
      this.kept.set(text, colour);
    }
    return colour;
  }

  /** The same colour as if it covered its ground. */
  opaqueOf(text: string): Rgb {
    let colour = this.opaque.get(text);
    if (colour === undefined) {
      const [r, g, b] = this.read(text);
      colour = [r, g, b];
      this.opaque.set(text, colour);
    }
    return colour;
  }

  private read(given: string): Rgba {
    const text = given.trim();
    const hex = hexOf(text);
    if (hex !== null) return [...hex, 1];
    const computed = this.computed(text);
    if (computed === '') return BLACK;
    return rgbaOf(computed) ?? pixelOf(computed) ?? BLACK;
  }

  private computed(text: string): string {
    const probe = document.createElement('span');
    probe.style.color = text;
    if (probe.style.color === '') return '';
    this.host.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }
}

/** `#rgb` or `#rrggbb`; a minified style sheet writes the short one. */
function hexOf(text: string): Rgb | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
  if (hex === undefined) return null;
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  const channel = (at: number) => parseInt(full.slice(at, at + 2), 16) / 255;
  return [channel(0), channel(2), channel(4)];
}

/** What browsers answer for most notations: `rgb(…)` or `rgba(…)`. */
function rgbaOf(text: string): Rgba | null {
  const inside = /^rgba?\(([^()]*)\)$/.exec(text)?.[1];
  const parts = inside?.split(/[\s,/]+/).filter((part) => part !== '') ?? [];
  const [r = NaN, g = NaN, b = NaN, alpha = 1] = parts.map(Number);
  return [r, g, b, alpha].every(Number.isFinite)
    ? [r / 255, g / 255, b / 255, alpha]
    : null;
}

/** For `oklch(…)`, `color(…)` and the like: one pixel painted with it. */
function pixelOf(text: string): Rgba | null {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#000';
  context.fillStyle = text;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, alpha = 0] = context.getImageData(
    0,
    0,
    1,
    1,
  ).data;
  return [r / 255, g / 255, b / 255, alpha / 255];
}
