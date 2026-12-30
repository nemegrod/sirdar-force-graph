/** Controls that show an icon without its word. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IconButton } from '../../src/react/ui/IconButton.js';
import { button, show, watchErrors } from '../helpers/react.js';
import {
  focusAsByKeyboard,
  isUnavailable,
  viewButton,
  viewCard,
} from '../helpers/view-card.js';

beforeEach(() => {
  watchErrors();
  focusAsByKeyboard();
});

const tooltip = () =>
  [...(screen.queryByRole('tooltip')?.children ?? [])].map(
    (line) => line.textContent,
  );
const description = (element: Element) => {
  const id = element.getAttribute('aria-describedby');
  return id === null ? null : document.getElementById(id)!.textContent;
};

describe('an icon button', () => {
  it('has a name and a hidden icon, no word', async () => {
    await show();
    for (const each of viewCard().querySelectorAll('button')) {
      expect(each.textContent).toBe('');
      const icon = each.querySelector('svg')!;
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.getAttribute('focusable')).toBe('false');
    }
  });

  it('shows its name after a rest of the pointer, and hides it', async () => {
    const user = userEvent.setup();
    await show();
    await user.hover(button('Zoom in'));
    expect(screen.queryByRole('tooltip')).toBeNull();
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(tooltip()).toEqual(['Zoom in']);
    await user.unhover(button('Zoom in'));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows no name for a finger', async () => {
    await show();
    const zoomIn = button('Zoom in');
    fireEvent.pointerOver(zoomIn, { pointerType: 'touch' });
    fireEvent.pointerMove(zoomIn, { pointerType: 'touch' });
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(screen.queryByRole('tooltip')).toBeNull();
    // The same events of a mouse do show it.
    fireEvent.pointerMove(zoomIn, { pointerType: 'mouse' });
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(tooltip()).toEqual(['Zoom in']);
  });

  it('gives the reason on keyboard focus and keeps the focus', async () => {
    const user = userEvent.setup();
    await show();
    const unpin = viewButton('Unpin all');
    expect(isUnavailable(unpin)).toBe(true);
    expect(unpin.disabled).toBe(false);
    expect(description(unpin)).toBe('No node is pinned');
    act(() => unpin.focus());
    expect(tooltip()).toEqual(['Unpin all', 'No node is pinned']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('is shown in the top layer where the browser has one', async () => {
    const shown = vi.fn();
    Object.assign(HTMLElement.prototype, { showPopover: shown });
    await show();
    act(() => viewButton('Fit').focus());
    const element = screen.getByRole('tooltip', { hidden: true });
    expect(element.getAttribute('popover')).toBe('manual');
    expect(shown).toHaveBeenCalledOnce();
    // Out of the card, and still under the element of the graph.
    expect(element.parentElement!.className).toBe('sfg');
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  });

  it('keeps tips in the tooltip only', () => {
    render(
      <IconButton
        icon="sliders"
        name="Settings"
        onClick={() => {}}
        tips={['First', 'Second']}
      />,
    );
    act(() => button('Settings').focus());
    expect(tooltip()).toEqual(['Settings', 'First', 'Second']);
    expect(description(button('Settings'))).toBeNull();
  });
});
