/**
 * The live region of the graph, always there so that a screen reader knows it
 * before its text changes.
 */
export class Announcer {
  readonly element = document.createElement('p');

  constructor() {
    this.element.className = 'sfg-announcer';
    this.element.setAttribute('aria-live', 'polite');
  }

  say(text: string): void {
    if (this.element.textContent !== text) this.element.textContent = text;
  }
}
