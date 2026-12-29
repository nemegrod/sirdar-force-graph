/**
 * Functions for which a browser could load something or read a value from
 * elsewhere, and the escapes that could hide them.
 */
const REFUSED = /\\|(url|var|env|attr|if)\(/i;

const answers = new Map<string, boolean>();
/** Never put into the page. */
let probe: HTMLElement | null = null;

/** Whether the browser takes the text as a colour; false where there is none. */
export function isColour(text: string): boolean {
  // Not kept: a document may be there at the next call.
  if (typeof document === 'undefined') return false;
  let answer = answers.get(text);
  if (answer === undefined) {
    answer = !REFUSED.test(text) && isTaken(text);
    answers.set(text, answer);
  }
  return answer;
}

function isTaken(text: string): boolean {
  probe ??= document.createElement('span');
  probe.style.color = '';
  probe.style.color = text;
  return probe.style.color !== '';
}
