/**
 * Functions for which a browser could load something or read a value from
 * elsewhere, and the escapes that could hide them.
 */
const REFUSED = /\\|(url|var|env|attr|if)\(/i;

const answers = new Map<string, boolean>();
/** Never put into the page. */
let probe: HTMLElement | null = null;

/** Whether the browser takes the text as a colour. */
export function isColour(text: string): boolean {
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
