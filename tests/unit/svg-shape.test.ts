// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { buildGraph } from '../../src/core/data/build-graph.js';
import type { Drawing } from '../../src/core/data/forms.js';
import { svgShape } from '../../src/core/index.js';

let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const svg = (content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg">${content}</svg>`;

const BLACK = '#000';

const warnings = () => warn.mock.calls.map(([text]) => String(text));

/** The drawing, after the check that the graph makes of what it is given. */
function drawn(text: string): Drawing {
  const shape = svgShape(text);
  const { graph } = buildGraph([{ id: 'a', shape }], []);
  const { picture } = graph.nodes.get('a')!;
  expect(picture).not.toBeNull();
  return picture!;
}

const drawnForms = (content: string) => drawn(svg(content)).forms;
const fillsOf = (content: string) =>
  drawnForms(content).map(({ fill }) => fill);

/** The numbers of a path text. */
const numbers = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);

/** The upright box round the outer contour. */
function box({ outer }: Drawing) {
  const all = numbers(outer);
  const x = all.filter((_, i) => i % 2 === 0);
  const y = all.filter((_, i) => i % 2 === 1);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

const farthest = ({ outer }: Drawing) => {
  const all = numbers(outer);
  return Math.max(
    ...all.flatMap((x, i) => (i % 2 ? [] : [Math.hypot(x, all[i + 1]!)])),
  );
};

/** Two texts that look the same: equal contours, up to the rounding. */
function expectSame(a: string, b: string) {
  const [first, second] = [box(drawn(svg(a))), box(drawn(svg(b)))];
  first.forEach((value, i) => expect(value).toBeCloseTo(second[i]!, 3));
  const area = ({ outer }: Drawing) => {
    const n = numbers(outer);
    let twice = 0;
    for (let i = 0; i < n.length; i += 2) {
      const j = (i + 2) % n.length;
      twice += n[i]! * n[j + 1]! - n[j]! * n[i + 1]!;
    }
    return twice;
  };
  expect(area(drawn(svg(a)))).toBeCloseTo(area(drawn(svg(b))), 2);
}

const STORE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path fill-rule="evenodd" d="M6 14H34L42 4H58V26L46 34L58 42V60H18L6 48Z M14 30a8 8 0 1 0 16 0a8 8 0 1 0-16 0Z"/>
  <path fill="#f2c14e" d="M28 44H48V52H28Z"/>
</svg>`;

describe('a picture', () => {
  it('is measured by its forms and has its hole, its colours and contour', () => {
    const drawing = drawn(STORE);
    expect(drawing.forms.map(({ evenOdd, fill }) => [evenOdd, fill])).toEqual([
      [true, '#000'],
      [false, '#f2c14e'],
    ]);
    // The box is 52 by 56 round (32, 32), and (58, 4) lies farthest away.
    const unit = Math.hypot(26, 28);
    const place = (x: number, y: number) =>
      [x, y].map((value) => expect.closeTo((value - 32) / unit, 3));
    expect(numbers(drawing.forms[1]!.d)).toEqual([
      ...place(28, 44),
      ...place(48, 44),
      ...place(48, 52),
      ...place(28, 52),
    ]);
    expect(drawing.outer.match(/M/g)).toHaveLength(1);
    expect(drawing.outer.match(/L/g)).toHaveLength(9);
    expect(drawing.holes).toBe(true);
    expect(drawing.bottom).toBeCloseTo(28 / unit, 3);
    expect(farthest(drawing)).toBeCloseTo(1, 4);
    expect(warn).not.toHaveBeenCalled();
  });

  it('is frozen, and equal for equal text', () => {
    const shape = svgShape(STORE);
    const { forms } = shape.drawing as Drawing;
    for (const item of [shape, shape.drawing, forms, ...forms]) {
      expect(Object.isFrozen(item)).toBe(true);
    }
    expect(svgShape(STORE)).toEqual(shape);
  });

  it.each([
    ['<rect x="1" y="2" width="4" height="3px"/>', '<path d="M1 2h4v3h-4"/>'],
    [
      '<rect width="8" height="6" rx="2"/>',
      '<path d="M2 0h4a2 2 0 012 2v2a2 2 0 01-2 2h-4a2 2 0 01-2-2v-2a2 2 0 012-2"/>',
    ],
    [
      '<circle cx="5" cy="5" r="5"/><path d="M10 5h9v1h-9z"/>',
      '<path d="M0 5A5 5 0 0110 5 5 5 0 010 5zm10 0h9v1h-9"/>',
    ],
    [
      '<ellipse rx="4" ry="2"/><rect y="2" width="1" height="5"/>',
      '<path d="M-4 0a4 2 0 1 0 8 0a4 2 0 1 0-8 0M0 2h1v5H0z"/>',
    ],
    ['<polygon points="0,0 4,0 0,3"/>', '<path d="M0 0 4 0 0 3"/>'],
    [
      '<polygon points="0,0 10,0 10,10 a 20 20 0 0 1 30 30"/>',
      '<path d="M0 0H10V10"/>',
    ],
    ['<polyline points="0 0 4 0 0 3 9"/>', '<path d="m0 0 4 0-4 3"/>'],
    // Smooth curves, and numbers and flags without anything between.
    [
      '<path d="M0 0c0 2 4 2 4 0s4-2 4 0v5h-8"/>',
      '<path d="M0 0C0 2 4 2 4 0C4-2 8-2 8 0V5H0Z"/>',
    ],
    [
      '<path d="M0 0q1 2 2 0t2 0v5H0"/>',
      '<path d="M0 0Q1 2 2 0Q3-2 4 0V5H0"/>',
    ],
    ['<path d="M.5.5 4.5.5 4.5 1e1"/>', '<path d="M.5 .5L4.5 .5L4.5 10z"/>'],
    // An error ends the path.
    ['<path d="M0 0h4v3h-4z 7 L99 99"/>', '<path d="M0 0h4v3h-4z"/>'],
    // Radii that are too small are enlarged.
    ['<path d="M0 0a1 1 0 0 1 8 0z"/>', '<path d="M0 0a4 4 0 0 1 8 0z"/>'],
    [
      '<g transform="translate(5) rotate(90 1 1)"><rect width="4" height="1" transform="scale(2,1)"/></g>',
      '<path d="M6 0h1v8h-1z"/>',
    ],
    [
      '<rect width="4" height="2" transform="skewX(45)"/>',
      '<path d="M0 0h4l2 2h-4z"/>',
    ],
    [
      '<rect width="4" height="2" transform="matrix(1 0 1 1 9 9),translate(1)"/>',
      '<path d="M0 0h4l2 2h-4z"/>',
    ],
    // A list with an error is none.
    [
      '<rect width="4" height="2" transform="scale(3 1) turn(5)"/>',
      '<path d="M0 0h4v2h-4z"/>',
    ],
  ])('%s looks as %s', (a, b) => {
    expectSame(a, b);
  });

  it('has a hole by either rule', () => {
    const inner = 'M2 2v4h4v-4z';
    const holes = (attributes: string, d: string) =>
      drawn(svg(`<path ${attributes} d="M0 0h8v8h-8z${d}"/>`)).holes;
    expect(holes('', inner)).toBe(true);
    expect(holes('', 'M2 2h4v4h-4z')).toBe(false);
    expect(holes('fill-rule="evenodd"', 'M2 2h4v4h-4z')).toBe(true);
    expect(holes('style="fill-rule: evenodd"', 'M2 2h4v4h-4z')).toBe(true);
  });

  it('takes for currentColor the color that the SVG gives there', () => {
    const box = 'width="4" height="4"';
    expect(
      fillsOf(`<g fill="currentColor">
        <rect ${box}/>
        <g color="red">
          <rect ${box}/>
          <rect ${box} style="color: blue"/>
          <rect ${box} color="currentColor"/>
          <rect ${box} color="var(--x)"/>
          <rect ${box} color="initial"/>
          <rect ${box} fill="initial"/>
        </g>
      </g>`),
    ).toEqual([BLACK, 'red', 'blue', 'red', 'red', BLACK, BLACK]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('marks what asks for the colour of the node, and nothing else', () => {
    const box = 'width="4" height="4"';
    const forms = drawnForms(`<g fill="CurrentColor">
        <rect ${box}/>
        <rect ${box} color="red"/>
        <rect ${box} fill="blue" color="red"/>
      </g>
      <rect ${box}/>`);
    expect(forms.map(({ fill, current }) => [fill, current])).toEqual([
      [BLACK, true],
      ['red', true],
      ['blue', undefined],
      [BLACK, undefined],
    ]);
    expect(Object.keys(forms[3]!).sort()).toEqual(['d', 'evenOdd', 'fill']);
  });

  it('takes colours from attribute, style and group', () => {
    const box = 'width="4" height="4"';
    expect(
      fillsOf(`<g fill="red">
        <rect ${box}/>
        <rect ${box} fill="blue"/>
        <rect ${box} fill="blue" style="fill:/* ; */green !important"/>
        <rect ${box} fill="inherit"/>
        <rect ${box} fill="none"/>
        <rect ${box} fill="currentColor"/>
        <rect ${box} fill="no colour"/>
        <rect ${box} fill="#&#x61;bc"/>
        <rect ${box} display="none"/>
        <a href="x"><switch><rect ${box}/></switch></a>
      </g><rect ${box}/>`),
    ).toEqual([
      'red',
      'blue',
      'green',
      'red',
      BLACK,
      BLACK,
      '#abc',
      'red',
      BLACK,
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves out what is hidden, but not what is visible in it', () => {
    const plate = '<rect width="4" height="4"/>';
    const hidden = (content: string) =>
      svg(`${plate}<g visibility="hidden" opacity=".5">
        <rect width="90" height="9" stroke="red"/><text>a</text>
        <g style="visibility:collapse"><path d="M0 0h50v50"><set/></path></g>
        ${content}</g>`);
    expect(drawn(hidden(''))).toEqual(drawn(svg(plate)));
    expect(warn).not.toHaveBeenCalled();
    expect(
      drawn(hidden('<rect width="8" height="4" visibility="visible"/>')).forms,
    ).toHaveLength(2);
    expect(warnings()).toEqual([
      'sirdar-force-graph: svgShape left out transparency',
    ]);
  });

  it('leaves out what is wholly transparent, and tells what is partly so', () => {
    const plate = '<rect width="4" height="4" fill="red"/>';
    const frame = (attributes: string) =>
      `<rect width="90" height="9" ${attributes}/>`;
    for (const unseen of [
      frame('fill="transparent"'),
      frame('fill="#f000"'),
      frame('fill="hsl(0 50% 50% / 0)"'),
      frame('color="rgba(1,2,3,0)" fill="currentColor"'),
      frame('opacity="0"'),
      frame('style="fill-opacity:0%"'),
      `<g opacity="-1" stroke="red">${frame('')}<text>a</text></g>`,
      `<g fill-opacity="0">${frame('fill="url(#a)"')}</g>`,
    ]) {
      expect(drawn(svg(plate + unseen))).toEqual(drawn(svg(plate)));
    }
    // No transparency at all, or none that is in force.
    drawn(
      svg(`${frame('fill="rgb(1, 2, 0)" opacity="100%" fill-opacity="none"')}
        <g fill-opacity=".5">${frame('fill-opacity="1"')}</g>`),
    );
    expect(warn).not.toHaveBeenCalled();

    const told = (content: string) => {
      warn.mockClear();
      expect(drawnForms(plate + content)).toHaveLength(2);
      return warnings();
    };
    const thin = ['sirdar-force-graph: svgShape left out transparency'];
    expect(told(frame('fill="#f008"'))).toEqual(thin);
    expect(told(frame('fill="lab(50 0 0 / .5)"'))).toEqual(thin);
    expect(told(`<g fill-opacity="50%">${frame('')}</g>`)).toEqual(thin);
    warn.mockClear();
    // The fill is not told, and the line is drawn.
    expect(
      drawnForms(plate + frame('fill-opacity="0" stroke="red"'))[1],
    ).toMatchObject({ line: { color: 'red' } });
    expect(warn).not.toHaveBeenCalled();
  });

  it('is measured by a line only when that has a stroke', () => {
    const square = 'M0 0h9v9h-9z';
    const alone = drawn(svg(`<path d="${square}"/>`));
    const line = 'M1e9 0L1e9 1';
    expect(drawn(svg(`<path d="${square}${line}"/>`))).toEqual(alone);
    expect(drawn(svg(`<path d="${square}"/><path d="${line}"/>`))).toEqual(
      alone,
    );
    expect(warn).not.toHaveBeenCalled();
    expect(
      drawn(svg(`<path d="${square}"/><path stroke="red" d="M9 0H99"/>`)).outer,
    ).not.toBe(alone.outer);
  });

  it('is read past a prolog, comments and with a prefix', () => {
    const { forms } = drawn(`<?xml version="1.0"?>
      <!DOCTYPE svg PUBLIC "a" "b" [ <!ENTITY e "<svg/>"> <!-- it's --> ]>
      <!-- <svg> --><s:svg xmlns:s="http://www.w3.org/2000/svg">
      <![CDATA[<s:rect width="9" height="9"/>]]>
      <s:rect width="1" height="1"/><rect width="5" height="5"/></s:svg>`);
    expect(forms).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the lines of a picture', () => {
  const box = 'width="4" height="4"';
  const linesIn = (content: string) =>
    drawnForms(content).map(({ line }) => line);

  it('are read from attribute, style and group, with their defaults', () => {
    const [plain, own, asking, gradient, ...none] = linesIn(`
      <g stroke="red" stroke-width="2" stroke-linecap="round">
        <rect ${box}/>
        <rect ${box} style="stroke: blue; stroke-width: 1px; stroke-linejoin: bevel;
          stroke-linecap: square; stroke-dasharray: 2, 1px"/>
        <rect ${box} stroke="currentColor" color="teal" stroke-width="x"/>
        <rect ${box} stroke="url(#a)"/>
        <rect ${box} stroke="none"/>
        <rect ${box} stroke="initial"/>
        <rect ${box} stroke="transparent"/>
        <rect ${box} stroke-opacity="0"/>
        <rect ${box} stroke-width="0"/>
        <rect ${box} stroke-width="2em"/>
      </g>`);
    // The box is 4 by 4, so that its corners are at 2 times the root of 2.
    const long = (value: number) => expect.closeTo(value / Math.sqrt(8), 2);
    expect(plain).toEqual({
      ...{ color: 'red', width: long(2), join: 'miter', cap: 'round' },
    });
    expect(own).toEqual({
      ...{ color: 'blue', width: long(1), join: 'bevel', cap: 'square' },
      dash: [long(2), long(1)],
    });
    expect(asking).toMatchObject({
      ...{ color: 'teal', current: true, width: long(1) },
    });
    expect(gradient).toMatchObject({ color: BLACK });
    expect(none).toEqual(Array(6).fill(undefined));
    expect(warnings()).toEqual([
      'sirdar-force-graph: svgShape left out gradients, relative lengths',
    ]);
  });

  it('grow with a matrix, or keep their px', () => {
    const [grown, fixed] = linesIn(`
      <g transform="scale(2 4)" stroke="red" stroke-dasharray="1 2">
        <rect ${box}/><rect ${box} vector-effect="non-scaling-stroke"/>
      </g>`);
    const unit = Math.hypot(4, 8);
    const long = (value: number) => expect.closeTo(value / unit, 2);
    expect(grown).toMatchObject({ width: long(3), dash: [long(3), long(6)] });
    expect(fixed).toMatchObject({ width: 1, fixed: true, dash: [1, 2] });
  });

  it('stay open where the SVG leaves them, and are measured by the middle', () => {
    const { forms, holes } = drawn(
      svg(`<g fill="none" stroke="red" stroke-width="3">
        <line x1="-5" x2="5" y1="1" y2="1"/><polyline points="0 0 0 1 0 2"/>
        <polygon points="-1 1 1 1 0 2"/><path d="M0 1h1M0 1h2z"/></g>`),
    );
    expect(forms.map(({ d }) => d.replace(/[^MLZ]/g, ''))).toEqual([
      ...['ML', 'MLL', 'MLLZ', 'MLMLZ'],
    ]);
    expect(forms.some((form) => 'fill' in form)).toBe(false);
    // From end to end, without the width.
    const ends = numbers(forms[0]!.d);
    expect(ends).toEqual([-1, 0, 1, 0].map((v) => expect.closeTo(v, 2)));
    // The polygon shuts off what is in it.
    expect(holes).toBe(true);
  });

  it('are the same shape at every width, and frozen', () => {
    const icon = (width: number) =>
      drawn(
        svg(`<circle r="5" fill="none" stroke="red" stroke-dasharray="1 1"
          stroke-width="${width}"/>`),
      );
    const [thin, wide] = [icon(1), icon(4)];
    expect(wide.outer).toBe(thin.outer);
    expect(wide.bottom).toBe(thin.bottom);
    const { line } = thin.forms[0]!;
    expect(Object.isFrozen(line)).toBe(true);
    expect(Object.isFrozen(line!.dash)).toBe(true);
  });

  it.each([
    ['a tiny dash', 'stroke-dasharray="1e-9"', undefined],
    ['zeros', 'stroke-dasharray="0 0"', undefined],
    ['a negative one', 'stroke-dasharray="1 -1"', undefined],
    ['per cent', 'stroke-dasharray="5%"', undefined],
    ['no number', 'stroke-dasharray="1 NaN"', undefined],
    ['too many', `stroke-dasharray="${'1 '.repeat(1_001)}"`, undefined],
    ['a dot', 'stroke-dasharray="0 2.5"', [0, expect.closeTo(0.5, 2)]],
  ])('have dashes only when they can be drawn: %s', (_, dash, expected) => {
    expect(linesIn(`<circle r="5" stroke="red" ${dash}/>`)[0]!.dash).toEqual(
      expected,
    );
  });
});

describe('the warning', () => {
  const plate = '<rect width="9" height="9"/>';

  it('names once and in order what is seen and dropped', () => {
    drawn(
      svg(`${plate}<style>secret</style>
        <text>secret</text><text>more</text><use href="#a"/><image href="b"/>
        <foreignObject/><svg/><rect width="50%" height="2"/>
        <g opacity=".5" filter="url(#f)" mask="url(#m)">
          <rect width="3" height="3" fill="url(#g)" stroke="red"><animate/></rect>
        </g>`),
    );
    expect(warnings()).toEqual([
      'sirdar-force-graph: svgShape left out gradients, ' +
        'transparency, filters, masks, text, images, reused forms, ' +
        'embedded content, style sheets, animation, relative lengths',
    ]);
  });

  it('says nothing of what would not be seen', () => {
    drawn(
      svg(`${plate}<defs><text>a</text><linearGradient/><use/></defs>
        <g display="none"><text>a</text></g><title>a</title><script>a</script>
        <g opacity="0.5"/><path d="M0 0L5 5" fill="url(#a)"/>
        <rect width="3" height="3" stroke="none"/>
        <rect width="3" height="3" stroke="red" stroke-width="0"/>
        <rect width="3" height="3" fill="none" filter="url(#a)"/>
        <rect width="3" height="3" stroke="url(#a)" stroke-opacity="0"/>
        <line x2="50%"/>`),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  const useless = '; the shape cannot be used';
  it.each([
    [
      svg('<text>a</text><path fill="none" d="M0 0h9v9"/>'),
      ` found no form to draw${useless} (left out: text)`,
    ],
    ['<svg/>', ` found no form to draw${useless}`],
    ['', `: the text is no SVG${useless}`],
    ['<html><svg></svg></html>', `: the text is no SVG${useless}`],
    [STORE.slice(0, -8), `: the text is no SVG${useless}`],
    [STORE.slice(0, 150), `: the text is no SVG${useless}`],
    [`<svg><rect width=9 height=9/></svg>`, `: the text is no SVG${useless}`],
    [
      `${svg(plate)}${' '.repeat(100_000)}`,
      `: the text is longer than 100,000 characters${useless}`,
    ],
    [undefined as unknown as string, `: the text is no SVG${useless}`],
  ])('says why a text gives no shape, case %#', (text, message) => {
    expect(svgShape(text)).toEqual({ drawing: null });
    expect(warnings()).toEqual([`sirdar-force-graph: svgShape${message}`]);
  });
});

describe('hostile text', () => {
  it('gives nothing of itself away, makes nothing and asks for nothing', () => {
    const made = vi.spyOn(document, 'createElementNS');
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const shape = svgShape(
      `<!DOCTYPE svg [<!ENTITY secret "secret">]>${svg(`
        <script>secret()</script><image href="https://example.org/secret"/>
        <rect width="9" height="9" id="secret" onload="secret()"
          fill="red/*secret*/" style="background:url(https://example.org/secret)"/>
        <rect width="8" height="8" fill="url(https://example.org/secret)"/>
        <rect width="7" height="7" fill="var(--secret)"/>
        <rect width="6" height="6" fill="&secret;"/>
        <a href="javascript:secret()"><circle r="4" fill="&#x110000;"/></a>
        <constructor/><__proto__ __proto__="secret"/>`)}`,
    );
    expect(shape.drawing).not.toBeNull();
    const { forms } = shape.drawing as Drawing;
    expect(forms.map(({ fill }) => fill)).toEqual([
      'red',
      BLACK,
      BLACK,
      BLACK,
      BLACK,
    ]);
    expect(JSON.stringify([shape, warnings()])).not.toMatch(/secret|example/);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(made).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(document.querySelector('svg, script, image')).toBeNull();
    vi.unstubAllGlobals();
  });

  const LENGTH = 99_000;
  const filled = (piece: string, before = '', after = '') =>
    svg(
      before +
        piece.repeat(Math.floor((LENGTH - before.length) / piece.length)) +
        after,
    );
  /** Numbers that differ from place to place, always the same ones. */
  const mixed = (count: number, piece: (next: () => number) => string) => {
    let state = 7;
    const next = () => (state = (state * 48_271) % 2_147_483_647) % 100;
    return Array.from({ length: count }, () => piece(next)).join('');
  };

  it.each([
    ['open groups', filled('<g>')],
    ['groups', svg('<g>'.repeat(14_000) + '</g>'.repeat(14_000))],
    ['small forms', filled('<circle r="1"/>')],
    ['spaces in a tag', filled(' ', '<rect')],
    ['spaces in a path', filled(' ', '<path d="M0 0h9', 'v9"/>')],
    ['moves', filled('M1 1', '<path d="', '"/>')],
    ['lines alone', filled('M1 1h1', '<path d="', '"/>')],
    ['one long line', filled('h1', '<path d="M0 0', '"/>')],
    ['letters in points', filled('a ', '<polygon points="', '"/>')],
    ['digits', filled('1', '<rect height="9" width="', 'x"/>')],
    ['openings of comments', filled('/*', '<rect fill="', '"/>')],
    ['a comment without end', filled('<!-', '<!--')],
    ['a declaration without end', `<!${'a'.repeat(LENGTH)}`],
    ['a bracket without end', `<!a [${'[]'.repeat(LENGTH / 2)}`],
    ['a name without end', `<svg ${'a'.repeat(LENGTH)}`],
    ['declarations of a style', filled('a', '<rect style="', '"/>')],
    ['entities', filled('&#1', '<path d="', '"/>')],
    ['a value without end', filled('a ', '<path d="')],
    [
      'a long colour handed on',
      svg(
        `<g fill="red${' x'.repeat(20_000)}">` +
          '<path d="M0 0h1v1"/>'.repeat(2_500) +
          '</g>',
      ),
    ],
    [
      'lines that cross',
      svg(`<path d="M0 0${mixed(16_000, (n) => `L${n()} ${n()}`)}"/>`),
    ],
    [
      'curves that cross',
      svg(`<path d="M0 0Q9 9 5 5${mixed(16_000, (n) => `T${n()} ${n()}`)}"/>`),
    ],
    [
      'forms that cross',
      svg(
        mixed(
          2_000,
          (n) => `<path d="M${n()} ${n()}L${n()} ${n()} ${n()} ${n()}"/>`,
        ),
      ),
    ],
    [
      'forms in one another',
      svg(
        Array.from(
          { length: 4_000 },
          (_, i) => `<circle r="${9e3 - i}"/>`,
        ).join(''),
      ),
    ],
    [
      'signs without a number',
      svg(
        '<path transform="rotate(1 -)" d="M0 0h9v9z-"/><g transform="scale(."/>',
      ),
    ],
    [
      'wide lines that cross',
      svg(
        `<path stroke="red" stroke-width="1e999" d="M0 0${mixed(16_000, (n) => `L${n()} ${n()}`)}"/>`,
      ),
    ],
    [
      'lines too thin to see',
      svg('<path stroke="red" stroke-width="1e-300" d="M0 0h9v9"/>'),
    ],
    ['many lines', filled('<line x2="1" stroke="red"/>')],
    [
      'long dashes handed on',
      svg(
        `<g stroke="red" stroke-dasharray="${'0 1 '.repeat(500)}">` +
          '<path d="M0 0h1v1"/>'.repeat(2_500) +
          '</g>',
      ),
    ],
    [
      'digits of a width',
      filled('1', '<path stroke="red" d="M0 0h9" stroke-width="', '!"/>'),
    ],
    [
      'spaces in dashes',
      filled(' ', '<path stroke="red" d="M0 0h9" stroke-dasharray="1', 'x"/>'),
    ],
    ['numbers without end', svg('<path d="M0 0h1e999v1e200h-1e308z"/>')],
    ['very large numbers', svg('<path d="M0 0h1e299v1e299h-1e299z"/>')],
    ['very small numbers', svg('<path d="M0 0h1e-320v1e-320h-1e-320z"/>')],
    [
      'a spike far out',
      svg('<path d="M0 0h9v9h-9zL90000 0 0 0C1e5 1e5-1e5 1e5 0 0"/>'),
    ],
  ])(
    'ends, and gives what the graph takes or nothing: %s',
    (_, text) => {
      expect(text.length).toBeLessThanOrEqual(100_000);
      const shape = svgShape(text);
      const { graph } = buildGraph([{ id: 'a', shape }], []);
      expect(graph.nodes.get('a')!.picture).toEqual(shape.drawing);
      expect(warn.mock.calls.length).toBeLessThanOrEqual(2);
      // Seconds on a busy build server.
    },
    60_000,
  );
});

describe('a drawing that a user could have made', () => {
  /** The distance of each point of the outer contour from the middle. */
  const distances = ({ outer }: Drawing) => {
    const all = numbers(outer);
    return all.flatMap((x, i) => (i % 2 ? [] : [Math.hypot(x, all[i + 1]!)]));
  };

  it('has a ring of arcs in nested groups, with a mark in its hole', () => {
    // The inner circle runs the other way round, so it is a hole by the
    // nonzero rule.
    const drawing = drawn(`<?xml version="1.0" encoding="UTF-8"?>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <g transform="translate(12 12)">
          <g transform="scale(2)" fill="currentColor">
            <path d="M0-5A5 5 0 1 1 0 5A5 5 0 1 1 0-5Z
                     M0-2A2 2 0 1 0 0 2A2 2 0 1 0 0-2Z"/>
          </g>
          <g transform="rotate(90)">
            <rect x="-1" y="-1" width="2" height="2" style="fill: #ff8800"/>
          </g>
        </g>
      </svg>`);
    expect(drawing.forms.map(({ fill }) => fill)).toEqual([BLACK, '#ff8800']);
    expect(drawing.holes).toBe(true);
    expect(drawing.outer.match(/M/g)).toHaveLength(1);
    for (const distance of distances(drawing)) {
      expect(distance).toBeCloseTo(1, 2);
    }
    box(drawing).forEach((value, i) =>
      expect(value).toBeCloseTo(i < 2 ? -1 : 1, 2),
    );
    expect(drawing.bottom).toBeCloseTo(1, 2);
    expect(drawing.forms[0]!.d.match(/M/g)).toHaveLength(2);
    expect(drawing.forms[0]!.d).toContain('C');
    // The mark is a tenth of the radius to each side, and stays in the middle.
    numbers(drawing.forms[1]!.d).forEach((value) =>
      expect(Math.abs(value)).toBeCloseTo(0.1, 3),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('has a folder with rounded corners and a window by the even-odd rule', () => {
    const drawing = drawn(`<svg xmlns="http://www.w3.org/2000/svg"
        width="48" height="48" viewBox="0 0 48 48">
      <title>Folder</title>
      <g style="fill:#336699; fill-rule:evenodd">
        <g transform="translate(4,8)">
          <path d="M0 4a4 4 0 0 1 4-4h10l4 4h18a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4Z
                   M14 14h12v10H14z"/>
        </g>
      </g>
      <g transform="matrix(1 0 0 1 4 8) translate(16 16)">
        <circle r="3" style="fill:gold;stroke:none"/>
      </g>
    </svg>`);
    expect(drawing.forms.map(({ evenOdd, fill }) => [evenOdd, fill])).toEqual([
      [true, '#336699'],
      [false, 'gold'],
    ]);
    expect(drawing.holes).toBe(true);
    expect(drawing.outer.match(/M/g)).toHaveLength(1);
    // The box is 40 by 32; the rounded corners lie 24 from its middle.
    box(drawing).forEach((value, i) =>
      expect(value).toBeCloseTo([-20, -16, 20, 16][i]! / 24, 3),
    );
    expect(Math.max(...distances(drawing))).toBeCloseTo(1, 4);
    expect(drawing.bottom).toBeCloseTo(16 / 24, 3);
    expect(warn).not.toHaveBeenCalled();
  });
});
