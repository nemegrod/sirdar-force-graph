import type { SvgShape } from '../types.js';
import { isColour, written } from './colour.js';
import type { Drawing } from './forms.js';
import { boundary, boxOf, flatten, inside, loopsOf, sweep } from './plane.js';
import { joined, lengthOf, matrixOf, pathText, UNMOVED } from './svg-path.js';
import type { Matrix } from './svg-path.js';

const MOST_CHARACTERS = 100_000;
/** Of the grid on which the contour is found, for half the box of the forms. */
const STEPS = 16_384;
/** The share of that half by which a curve may miss its pieces. */
const TOLERANCE = 1 / 2_000;

/** What can be seen in an SVG and is not drawn, in the order of telling. */
const KINDS = [
  'strokes',
  'gradients',
  'transparency',
  'filters',
  'masks',
  'text',
  'images',
  'reused forms',
  'embedded content',
  'style sheets',
  'animation',
  'relative lengths',
] as const;
type Kind = (typeof KINDS)[number];

/** Values that leave a colour or rule as it is inherited. */
const INHERITED = /^(|inherit|unset|revert(-layer)?)$/i;
/** Values that switch an effect off. */
const OFF = /^(|inherit|unset|revert(-layer)?|none|initial)$/i;

const NONE = 'none';
const GRADIENT = 'url(';
/** Handed down as a word, so that a `color` further in counts. */
const CURRENT = 'currentcolor';
/** Of a form without a colour that can be used, as in any SVG. */
const BLACK = '#000';

/** An open element, with what it hands on. */
interface Open {
  /**
   * A group; an element that is seen, of whose content only animation counts;
   * or one of whose content nothing is seen.
   */
  readonly holds: 'forms' | 'animation' | 'nothing';
  readonly matrix: Matrix;
  /** A colour, `NONE`, `GRADIENT` or `CURRENT`. */
  readonly fill: string;
  /** What `CURRENT` stands for when the node gives no colour. */
  readonly color: string;
  /** 1 or more: opaque; 0 or less: nothing is seen of the fill. */
  readonly fillOpacity: number;
  readonly evenOdd: boolean;
  readonly stroke: boolean;
  /** Its strokes have the width 0. */
  readonly thin: boolean;
  /** Not seen, but a form further in can be. */
  readonly hidden: boolean;
  /** Told once a form is seen. */
  readonly lost: readonly Kind[];
}

const ROOT: Open = {
  holds: 'forms',
  matrix: UNMOVED,
  fill: BLACK,
  color: BLACK,
  fillOpacity: 1,
  evenOdd: false,
  stroke: false,
  thin: false,
  hidden: false,
  lost: [],
};
const HIDDEN: Open = { ...ROOT, holds: 'nothing' };

type Form = Drawing['forms'][number] & {
  /** Told when the form fills something. */
  readonly lost: readonly Kind[];
};

/**
 * Turns the text of an SVG into a shape for nodes, to be made once and given to
 * any number of them. Read are the filled forms and their colours. A form whose
 * fill is `currentColor` takes the `color` of each node, and what the SVG says
 * when the node gives none; one without a fill is black. Everything else,
 * strokes and gradients among it, is dropped, and a warning in the console names
 * its kinds. A text without filled forms gives a shape that cannot be used, and
 * never an error.
 */
export function svgShape(text: string): SvgShape {
  const lost = new Set<Kind>();
  let drawing: Drawing | null = null;
  let trouble = '';
  let useless = '; the shape cannot be used';
  if (typeof text === 'string' && text.length > MOST_CHARACTERS) {
    trouble = ': the text is longer than 100,000 characters';
  } else {
    const forms = typeof text === 'string' ? formsOf(text, lost) : null;
    drawing = forms && drawingOf(forms, lost);
    const kinds = KINDS.filter((kind) => lost.has(kind)).join(', ');
    if (forms === null) {
      trouble = ': the text is no SVG';
    } else if (drawing === null) {
      trouble = ' found no filled form';
      if (kinds !== '') useless += ` (left out: ${kinds})`;
    } else if (kinds !== '') {
      trouble = ` left out ${kinds}`;
      useless = '';
    }
  }
  if (trouble !== '')
    console.warn(`sirdar-force-graph: svgShape${trouble}${useless}`);
  return Object.freeze({ drawing });
}

/**
 * The expressions of the reader begin at one place and never look at a piece of
 * text more than a few times, also when they fail: no part can end where the
 * next one could begin as well. One that fails ends the reading.
 */
const SKIPPED =
  /<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\?[^]*?\?>|<!(?!--|\[CDATA\[)[^[>]*(?:\[[^\]]*\][^>]*)?>/y;
const CLOSING = /<\/[^\s<>/="'&]+\s*>/y;
const OPENING = /<([^\s<>/="'&]+)/y;
const ATTRIBUTE = /\s*([^\s<>/="'&]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
const END = /\s*(\/?>)/y;

/** The filled forms in the coordinates of the SVG; null when the text is none. */
function formsOf(text: string, lost: Set<Kind>): Form[] | null {
  const forms: Form[] = [];
  const open: Open[] = [];
  let prefix: string | null = null;
  let at = 0;
  const take = (what: RegExp) => {
    what.lastIndex = at;
    const found = what.exec(text);
    if (found !== null) at = what.lastIndex;
    return found;
  };
  for (;;) {
    at = text.indexOf('<', at);
    if (at < 0) return null;
    if (/[!?]/.test(text.charAt(at + 1))) {
      if (take(SKIPPED) === null) return null;
    } else if (text[at + 1] === '/') {
      if (take(CLOSING) === null || open.pop() === undefined) return null;
    } else {
      const name = take(OPENING)?.[1];
      if (name === undefined) return null;
      const attributes = new Map<string, string>();
      let end: RegExpExecArray | null;
      while ((end = take(END)) === null) {
        const attribute = take(ATTRIBUTE);
        if (attribute === null) return null;
        const [, key = '', double, single = ''] = attribute;
        attributes.set(key, decoded(double ?? single));
      }
      const parent = open.at(-1);
      if (prefix === null) {
        if (name !== 'svg' && !name.endsWith(':svg')) return null;
        prefix = name.slice(0, -3);
      }
      const own = name.startsWith(prefix) ? name.slice(prefix.length) : '';
      const element = elementOf(own, attributes, parent, forms, lost);
      if (end[1] === '>') open.push(element);
    }
    // The root is closed; what follows it does not count.
    if (prefix !== null && open.length === 0) return forms;
  }
}

const ENTITIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

/** The value of an attribute without its entities; those of a document stay. */
function decoded(value: string): string {
  return value.replace(
    /&(?:#x([\da-fA-F]{1,7})|#(\d{1,7})|(lt|gt|amp|quot|apos));/g,
    (_, hex?: string, decimal?: string, name = '') => {
      if (name !== '') return ENTITIES[name]!;
      const code = hex === undefined ? Number(decimal) : parseInt(hex, 16);
      return code > 0x10ffff ? '' : String.fromCodePoint(code);
    },
  );
}

/**
 * Without comments, which would otherwise get out with a colour. One that is
 * not closed goes to the end, so that no search is made twice.
 */
const uncommented = (css: string) => css.replace(/\/\*[^]*?(?:\*\/|$)/g, ' ');

/** The values of an element, those of its own `style` before the others. */
function valuesOf(
  attributes: ReadonlyMap<string, string>,
): (name: string) => string {
  const styles = new Map<string, string>();
  const style = uncommented(attributes.get('style') ?? '');
  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const value = declaration.slice(colon + 1).split('!', 1)[0]!;
    styles.set(declaration.slice(0, colon).trim().toLowerCase(), value.trim());
  }
  return (name) =>
    styles.get(name) ?? uncommented(attributes.get(name) ?? '').trim();
}

// The browser takes `initial` and `currentColor` as colours, but they would be
// those of the page.
const IS_INITIAL = /^initial$/i;
const IS_CURRENT = /^currentcolor$/i;

function fillOf(value: string): string {
  if (/^none$/i.test(value)) return NONE;
  if (/url\(/i.test(value)) return GRADIENT;
  if (IS_CURRENT.test(value)) return CURRENT;
  return IS_INITIAL.test(value) || !isColour(value) ? BLACK : value;
}

function colorOf(value: string, inherited: string): string {
  if (IS_INITIAL.test(value)) return BLACK;
  return IS_CURRENT.test(value) || !isColour(value) ? inherited : value;
}

/** A value of `opacity`, or the other when it is none. */
function opacityOf(value: string, other: number): number {
  const number = Number(value.replace(/%$/, '') || NaN);
  if (Number.isNaN(number)) return other;
  return value.endsWith('%') ? number / 100 : number;
}

/**
 * How the browser writes a colour that is wholly transparent, and one that has
 * any transparency. A mixture of colours comes back as it was and is neither.
 */
const UNSEEN = /^(transparent|rgba\([^()]*, 0\)|[\w-]+\([^()]*\/ 0\))$/;
const THIN = /^(rgba\(|[\w-]+\([^()]*\/)/;

/** Reads one element, adds its form and says what it hands on. */
function elementOf(
  name: string,
  attributes: ReadonlyMap<string, string>,
  above: Open | undefined,
  forms: Form[],
  lost: Set<Kind>,
): Open {
  const parent = above ?? ROOT;
  if (name === 'style') lost.add('style sheets');
  if (parent.holds === 'nothing') return HIDDEN;
  if (/^(animate(Motion|Transform)?|set)$/.test(name)) {
    if (!parent.hidden) lost.add('animation');
    return HIDDEN;
  }
  if (parent.holds === 'animation') return HIDDEN;

  const value = valuesOf(attributes);
  const opacity = opacityOf(value('opacity'), 1);
  if (/^none$/i.test(value('display')) || opacity <= 0) return HIDDEN;
  /** What an element hands on: its own, read anew, or what it was handed. */
  const handed = <T>(key: string, before: T, read: (own: string) => T): T =>
    INHERITED.test(value(key)) ? before : read(value(key));
  const effects = [
    opacity < 1 ? 'transparency' : null,
    OFF.test(value('filter')) ? null : 'filters',
    OFF.test(value('mask')) && OFF.test(value('clip-path')) ? null : 'masks',
  ] as const;
  const element: Open = {
    holds: 'forms',
    matrix: joined(parent.matrix, matrixOf(attributes.get('transform') ?? '')),
    fill: handed('fill', parent.fill, fillOf),
    color: handed('color', parent.color, (own) => colorOf(own, parent.color)),
    fillOpacity: opacityOf(value('fill-opacity'), parent.fillOpacity),
    evenOdd: handed('fill-rule', parent.evenOdd, (own) =>
      /^evenodd$/i.test(own),
    ),
    stroke: handed(
      'stroke',
      parent.stroke,
      (own) => !/^(none|transparent|initial)$/i.test(own),
    ),
    thin: handed('stroke-width', parent.thin, (own) => parseFloat(own) === 0),
    hidden: handed('visibility', parent.hidden, (own) =>
      /^(hidden|collapse)$/i.test(own),
    ),
    // Each kind once, however deep the groups.
    lost: [
      ...new Set([...parent.lost, ...effects.filter((kind) => kind !== null)]),
    ],
  };
  const seen: Open = { ...element, holds: 'animation' };
  const tell = (...kinds: readonly Kind[]) => {
    if (!element.hidden) {
      for (const kind of [...element.lost, ...kinds]) lost.add(kind);
    }
    return seen;
  };
  const stroked = element.stroke && !element.thin;

  switch (name) {
    case 'svg':
      return above === undefined ? element : tell('embedded content');
    case 'g':
    case 'a':
    case 'switch':
      return element;
    case 'line':
      return stroked ? tell('strokes') : seen;
    case 'text':
      return tell('text');
    case 'image':
      return tell('images');
    case 'use':
      return tell('reused forms');
    case 'foreignObject':
      return tell('embedded content');
  }

  const { matrix, fill, color, fillOpacity, evenOdd } = element;
  const gradient = fill === GRADIENT;
  const colour = gradient ? BLACK : fill === CURRENT ? color : fill;
  const seenAs = written(colour);
  const filled = fill !== NONE && fillOpacity > 0 && !UNSEEN.test(seenAs);
  const data = dataOf(name, attributes);
  if (data === undefined) return HIDDEN;
  if (element.hidden || (!filled && !stroked)) return seen;
  if (data === null) return tell('relative lengths');
  const d = pathText(data, matrix);
  if (d === '') return seen;
  if (stroked) tell('strokes');
  // A line alone fills nothing, and far away it would make the grid coarse.
  const areas = d.replace(/M[^MLCZ]*L[^MLCZ]*Z/g, '');
  if (filled && areas !== '') {
    const own: Kind[] = [...element.lost];
    if (gradient) own.push('gradients');
    if (fillOpacity < 1 || THIN.test(seenAs)) own.push('transparency');
    // Without the word a drawing has no such member at all.
    const current = fill === CURRENT ? ({ current: true } as const) : {};
    forms.push({ d: areas, evenOdd, fill: colour, ...current, lost: own });
  }
  return seen;
}

/**
 * Any form as path data; null when it has a length that is relative, undefined
 * for an element that is no form.
 */
function dataOf(
  name: string,
  attributes: ReadonlyMap<string, string>,
): string | null | undefined {
  if (name === 'path') return attributes.get('d') ?? '';
  if (/^poly(gon|line)$/.test(name)) {
    // Read as a path, of which a letter would be a command: there they end.
    const points = attributes.get('points') ?? '';
    return `M${points.replace(/[a-df-z][^]*/i, '')}`;
  }
  if (!/^(rect|circle|ellipse)$/.test(name)) return undefined;
  let relative = false;
  const length = (key: string): number | undefined => {
    const value = (attributes.get(key) ?? '').trim();
    if (value === '' || value === 'auto') return undefined;
    const number = lengthOf(value);
    relative ||= Number.isNaN(number);
    return number;
  };
  // Without one of the two radii it is as the other.
  const circle = name === 'circle';
  const one = length(circle ? 'r' : 'rx');
  const other = circle ? one : length('ry');
  let across = Math.max(0, one ?? other ?? 0);
  let down = Math.max(0, other ?? one ?? 0);

  let data = '';
  if (name === 'rect') {
    const [x, y] = [length('x') ?? 0, length('y') ?? 0];
    const [width, height] = [length('width') ?? 0, length('height') ?? 0];
    if (width > 0 && height > 0) {
      across = Math.min(across, width / 2);
      down = Math.min(down, height / 2);
      if (across * down === 0) across = down = 0;
      const corner = `a${across} ${down} 0 0 1 `;
      const [level, upright] = [width - 2 * across, height - 2 * down];
      data =
        `M${x + across} ${y}h${level}${corner}${across} ${down}` +
        `v${upright}${corner}${-across} ${down}` +
        `h${-level}${corner}${-across} ${-down}` +
        `v${-upright}${corner}${across} ${-down}`;
    }
  } else if (across > 0 && down > 0) {
    const half = `a${across} ${down} 0 1 1 `;
    data =
      `M${(length('cx') ?? 0) - across} ${length('cy') ?? 0}` +
      `${half}${2 * across} 0${half}${-2 * across} 0`;
  }
  return relative ? null : data;
}

/** Measures the forms together and moves them to the unit of a drawing. */
function drawingOf(given: readonly Form[], lost: Set<Kind>): Drawing | null {
  // The ends of the curves are enough to say how fine their pieces must be.
  const { half } = boxOf(given.flatMap(({ d }) => flatten(d, Infinity)));
  const swept = sweep(
    given.map(({ d, evenOdd }) => ({
      loops: flatten(d, half * TOLERANCE),
      evenOdd,
    })),
    STEPS,
  );
  const { origin, step, strips, fills } = swept;
  const within = inside(swept);
  const contour = loopsOf(
    boundary(swept, (strip, span) => within[strip]![span]!),
  );
  if (contour.length === 0) return null;
  const gaps = boundary(
    swept,
    (strip, span) => within[strip]![span]! && strips[strip]![span]!.form < 0,
  );

  const { middle } = boxOf(contour);
  let radius = 0;
  let bottom = 0;
  let outer = '';
  for (const loop of contour) {
    for (let i = 0; i < loop.length; i += 2) {
      const [x, y] = [loop[i]!, loop[i + 1]!];
      radius = Math.max(radius, Math.hypot(x - middle[0], y - middle[1]));
      bottom = Math.max(bottom, y - middle[1]);
      outer += `${i > 0 ? 'L' : 'M'}${x} ${y}`;
    }
    outer += 'Z';
  }
  const centre = [
    origin[0] + middle[0] * step,
    origin[1] + middle[1] * step,
  ] as const;
  const forms = given
    .filter((_, form) => fills[form])
    .map(({ d, lost: kinds, ...look }) => {
      for (const kind of kinds) lost.add(kind);
      return Object.freeze({
        ...look,
        d: placed(d, centre, radius * step),
      });
    });
  return Object.freeze({
    forms: Object.freeze(forms),
    outer: placed(outer, middle, radius),
    bottom: rounded(bottom / radius),
    // A gap of one step between two forms is of the rounding, and no hole.
    holes: loopsOf(gaps).length > 0,
  });
}

/** A path text seen from another middle and in another unit. */
function placed(
  d: string,
  middle: readonly [number, number],
  unit: number,
): string {
  // x and y take turns through the whole text.
  let axis: 0 | 1 = 1;
  return d.replace(/[^MLCZ ]+/g, (number) => {
    axis = axis === 0 ? 1 : 0;
    return `${rounded((Number(number) - middle[axis]) / unit)}`;
  });
}

/** With five decimals, which never gives an exponent. */
const rounded = (value: number) => Math.round(value * 1e5) / 1e5;
