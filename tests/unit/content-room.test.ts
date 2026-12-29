/** Where the application's content stands and what takes the pointer. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const sheet = readFileSync(
  new URL('../../src/style.css', import.meta.url),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rule that has this selector alone. */
function rule(selector: string): string {
  const start = sheet.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return sheet.slice(start, sheet.indexOf('}', start));
}

it('lets an own element ignore the insets, the card keep inside them', () => {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    expect(rule('.sfg-centre')).toContain(`${side}: var(--sfgi-inset-${side}`);
    expect(rule('.sfg-centre-own')).toContain(`${side}: 0;`);
  }
  // Of equal weight, so the later rule wins.
  expect(sheet.indexOf('\n.sfg-centre-own {')).toBeGreaterThan(
    sheet.indexOf('\n.sfg-centre {'),
  );
});

it('gives the pointer to the message and the children alone', () => {
  for (const around of ['.sfg-centre', '.sfg-content']) {
    expect(rule(around)).toContain('pointer-events: none');
  }
  for (const own of ['.sfg-centre-message > *', '.sfg-content > *']) {
    expect(rule(`:where(${own})`)).toContain('pointer-events: auto');
  }
  expect(sheet).not.toMatch(/\.sfg-centre-own[^{,]*>/);
});
