/** The look comes from one set of variables, read from the source. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sheet = readFileSync(
  new URL('../../src/style.css', import.meta.url),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//g, '');

const mapped = new Map(
  [
    ...sheet.matchAll(
      /(--sfgi-[\w-]+):\s*var\(\s*(--sfg-[\w-]+),\s*([^;]+)\);/g,
    ),
  ]
    // Internal name, public name, default.
    .map(([, name = '', from = '', value = '']) => [
      name,
      { from, value: value.trim().replace(/\s+/g, ' ') },
    ]),
);

const DEFAULTS = {
  '--sfg-background': '#ffffff',
  '--sfg-text': '#2f3437',
  '--sfg-font-size': '0.75rem',
  '--sfg-hint-size': '1.5rem',
  '--sfg-node': '#8a8883',
  '--sfg-link': '#8a8883',
  '--sfg-ring': '#111111',
  '--sfg-dimmed': '35%',
  '--sfg-muted': '#6b6a66',
  '--sfg-surface': '#ffffff',
  '--sfg-strong': '#111111',
  '--sfg-radius-control': '8px',
  '--sfg-focus': 'var(--sfg-accent, #4338ca)',
  '--sfg-card': 'color-mix(in srgb, var(--sfgi-surface) 94%, transparent)',
  '--sfg-hover': '#f7f6f3',
  '--sfg-border': '#eaeaea',
  '--sfg-border-strong': '#d9d8d4',
  '--sfg-accent': '#4338ca',
  '--sfg-accent-hover': '#3730a3',
  '--sfg-accent-tint': '#eeeffb',
  '--sfg-badge-background': '#f1f1ef',
  '--sfg-badge-text': '#5a5955',
  '--sfg-shadow':
    '0 6px 20px rgba(17, 17, 17, 0.08), 0 1px 3px rgba(17, 17, 17, 0.06)',
  '--sfg-radius-card': '12px',
};

/** Set on the component in code, not by the sheet. */
const SET_IN_CODE =
  /^--sfgi-(inset-(top|right|bottom|left)|height|fill|hint-offset)$/;

/** The rules but for the one that maps the variables. */
const rules = sheet.replace(/\.sfg,\s*\.sfg-graph\s*\{[^}]*\}/, '');

describe('the variables', () => {
  it('have their documented defaults, each mapped once', () => {
    const found = [...mapped.values()].map(({ from, value }) => [from, value]);
    expect(Object.fromEntries(found)).toEqual(DEFAULTS);
    expect(found).toHaveLength(Object.keys(DEFAULTS).length);
  });

  it('are read in one place and set nowhere', () => {
    expect(sheet).not.toMatch(/--sfg-[\w-]+\s*:/);
    expect(rules).not.toMatch(/var\(--sfg-|--sfgi-[\w-]+\s*:/);
  });

  it('are all used, and no unknown one is', () => {
    const used = [...rules.matchAll(/var\(\s*(--[\w-]+)/g)].map(
      ([, name]) => name,
    );
    const own = used.filter((name = '') => !SET_IN_CODE.test(name));
    expect([...new Set(own)].sort()).toEqual([...mapped.keys()].sort());
  });

  it('are the only colours', () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i);
  });
});

function contrast(...colours: [string, string]): number {
  const [dark = 0, light = 0] = colours
    .map((hex) => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
        const c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

describe('the default look', () => {
  const on = (name: keyof typeof DEFAULTS) =>
    contrast(DEFAULTS[name], DEFAULTS['--sfg-background']);

  it('has text of at least 4.5:1 and marks of at least 3:1', () => {
    for (const name of ['--sfg-text', '--sfg-muted'] as const) {
      expect(on(name), name).toBeGreaterThanOrEqual(4.5);
    }
    for (const name of ['--sfg-node', '--sfg-link', '--sfg-ring'] as const) {
      expect(on(name), name).toBeGreaterThanOrEqual(3);
    }
    expect(contrast('#4338ca', '#ffffff')).toBeGreaterThanOrEqual(3);
  });

  it('has no transition outside the block for motion', () => {
    const outside = sheet.replace(
      /@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g,
      '',
    );
    expect(outside).not.toMatch(/(transition|animation)[\w-]*\s*:/);
  });

  it('has no hover outside the block for a pointer that can rest', () => {
    const outside = sheet.replace(
      /@media \(hover: hover\)\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g,
      '',
    );
    expect(sheet).toContain(':hover');
    expect(outside).not.toContain(':hover');
  });

  it('cuts cards at the edges and keeps the tooltip at its width', () => {
    expect(sheet).toMatch(/\.sfg\s*\{[^}]*overflow:\s*clip/);
    expect(sheet).toMatch(/\.sfg-tooltip \*\s*\{\s*box-sizing:\s*border-box/);
  });

  it("layers the application's content over the cards and the middle", () => {
    expect(sheet).toMatch(/\.sfg-content\s*\{[^}]*z-index:\s*21;/);
  });

  it("gives the rules on the application's elements no weight", () => {
    for (const rule of ['.sfg-content > *', '.sfg-centre-message > *']) {
      expect(sheet).toContain(`\n:where(${rule}) {`);
    }
  });

  it('sizes text by the root font size, so that it grows with it', () => {
    const sizes = [...sheet.matchAll(/(?<![\w-])font-size:\s*([^;]+);/g)];
    expect(sizes.length).toBeGreaterThan(10);
    for (const [, size] of sizes) {
      expect(size).toMatch(/^([\d.]+rem|var\(--sfgi-(font|hint)-size\))$/);
    }
    expect(sheet).toContain('var(--sfg-font-size, 0.75rem)');
  });

  it('sizes the text of both graphs on the stage, which each takes over', () => {
    const sized = [...rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body = '']) => body.includes('var(--sfgi-font-size)'))
      .map(([, selector = '']) => selector.trim());
    expect(sized).toContain('.sfg-stage');
    // A size of its own on a graph or its text would hide the one of the stage.
    const ofTheGraph =
      /\.sfg-(svg|3d|node-label|link-label|link-mark|mark-text)\b/;
    for (const [, selector = '', body = ''] of rules.matchAll(
      /([^{}]+)\{([^{}]*)\}/g,
    )) {
      if (ofTheGraph.test(selector)) expect(body).not.toMatch(/font-size:/);
    }
  });

  it('fetches nothing', () => {
    expect(sheet).not.toMatch(/url\(|@import|image-set/);
  });
});

describe('where the accent is', () => {
  const found = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    ([, selectors = '', body = '']) => ({
      selectors: selectors.split(',').map((each) => each.trim()),
      body,
    }),
  );
  /** The declarations of the rules that list exactly this selector. */
  const body = (selector: string) =>
    found
      .filter(({ selectors }) => selectors.includes(selector))
      .map((rule) => rule.body)
      .join('\n');
  const background = (name: string) =>
    new RegExp(`(?<![\\w-])background:\\s*var\\(--sfgi-${name}\\)`);

  it('is not on the marks of the graph', () => {
    const mark = /\.sfg-(svg|link|arrow|node|hatch|ring|overlay)(?![a-z0-9])/;
    const marks = found.filter(({ selectors }) =>
      selectors.some((each) => mark.test(each)),
    );
    expect(marks.length).toBeGreaterThan(10);
    for (const rule of marks) {
      expect(rule.body, rule.selectors.join()).not.toMatch(/--sfgi-accent/);
    }
  });

  it.each([
    ".sfg-result[aria-selected='true']",
    ".sfg-menu .sfg-menu-item[aria-checked='true']",
  ])('tints the current choice and sets a bar at it: %s', (row) => {
    expect(body(row)).toMatch(background('accent-tint'));
    expect(body(`${row}::before`)).toMatch(background('accent'));
    expect(body(`${row}::before`)).toMatch(/width:\s*2px/);
  });

  it.each([
    ['webkit-slider-thumb', 'webkit-slider-runnable-track'],
    ['moz-range-thumb', 'moz-range-track'],
  ])('fills the thumb of the slider, on a muted track: %s', (thumb, track) => {
    expect(body(`.sfg-range::-${thumb}`)).toMatch(background('accent'));
    expect(body(`.sfg-range::-${track}`)).toMatch(background('muted'));
  });
});
