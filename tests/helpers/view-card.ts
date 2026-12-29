/**
 * The way to the card at the bottom right and to the settings behind one of its
 * buttons, so that a change of the card changes one place.
 */
import { screen, within } from '@testing-library/react';
import { vi } from 'vitest';

export const viewCard = () =>
  screen.getByRole('region', { name: 'Settings and view' });

/** An icon button of the card, by its accessible name. */
export const viewButton = (name: string | RegExp) =>
  within(viewCard()).getByRole<HTMLButtonElement>('button', { name });

/** Its name carries the layout in use. */
export const layoutButton = () => viewButton(/^Layout: /);

/** Exposed as disabled, while it keeps keyboard focus. */
export const isUnavailable = (button: Element) =>
  button.getAttribute('aria-disabled') === 'true';

export const settingsDialog = () =>
  screen.queryByRole('dialog', { name: 'Settings' });

/**
 * jsdom never matches `:focus-visible`, which the tooltip asks on focus. Every
 * focused element then counts as focused by keyboard, until mocks are restored.
 */
export function focusAsByKeyboard(): void {
  const { matches } = Element.prototype;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    return selector === ':focus-visible'
      ? this === document.activeElement
      : matches.call(this, selector);
  });
}
