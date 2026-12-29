/**
 * Functions for which a browser could load something or read a value from
 * elsewhere, and the escapes that could hide them.
 */
const REFUSED = /\\|(url|var|env|attr|if)\(/i;

const answers = new Map<string, string>();
/** Never put into the page. */
let probe: HTMLElement | null = null;

/** Whether the browser takes the text as a colour; false where there is none. */
export const isColour = (text: string): boolean => written(text) !== '';

/** A colour as the browser writes it; '' for a text that is none. */
export function written(text: string): string {
  // Not kept: a document may be there at the next call.
  if (typeof document === 'undefined') return '';
  let answer = answers.get(text);
  if (answer === undefined) {
    answer = REFUSED.test(text) ? '' : taken(text);
    answers.set(text, answer);
  }
  return answer;
}

function taken(text: string): string {
  probe ??= document.createElement('span');
  probe.style.color = '';
  probe.style.color = text;
  return probe.style.color;
}
