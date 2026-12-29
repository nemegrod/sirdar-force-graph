/** The layout menu. */
import { act, fireEvent, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  flush,
  menu,
  row,
  rowName,
  rows,
  show,
  watchErrors,
} from '../helpers/react.js';
import { focusAsByKeyboard, layoutButton } from '../helpers/view-card.js';

beforeEach(watchErrors);

const named = () => layoutButton().getAttribute('aria-label');
const checked = () =>
  rows()
    .filter((each) => each.getAttribute('aria-checked') === 'true')
    .map(rowName);

describe('the layout menu', () => {
  it('names four layouts, marks the current one and keeps the keys', async () => {
    const user = userEvent.setup();
    focusAsByKeyboard();
    await show();
    expect(named()).toBe('Layout: Force');

    await user.click(layoutButton());
    await flush();
    expect(screen.getByRole('menu', { name: 'Layout' })).toBeTruthy();
    expect((menu() as HTMLElement).style.width).toBe('200px');
    expect(rows().map(rowName)).toEqual([
      'Force',
      'Layered',
      'Radial',
      'Grouped',
      'Reset layout',
    ]);
    expect(checked()).toEqual(['Force']);
    expect(document.activeElement).toBe(rows()[0]);
    for (const each of rows()) {
      const hint = document.getElementById(
        each.getAttribute('aria-describedby')!,
      )!;
      expect(hint.hidden).toBe(true);
      act(() => each.focus());
      expect(screen.getByRole('tooltip').textContent).toBe(hint.textContent);
    }

    await user.click(row('Radial'));
    await flush();
    expect(menu()).toBeNull();
    expect(named()).toBe('Layout: Radial');
    expect(document.activeElement).toBe(layoutButton());

    for (const press of ['{Enter}', ' ', '{ArrowDown}']) {
      await user.keyboard(press);
      await flush();
      expect(checked()).toEqual(['Radial']);
      await user.keyboard('{Escape}');
      await flush();
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(layoutButton());
    }
  });

  it('closes on its button and resets', async () => {
    const view = await show();
    fireEvent.click(layoutButton());
    await flush();
    fireEvent.click(layoutButton());
    await flush();
    expect(menu()).toBeNull();

    act(() => view.graph.setLinkDistance(150));
    await flush();
    fireEvent.click(layoutButton());
    await flush();
    fireEvent.click(row('Reset layout'));
    await flush();
    expect(view.graph.state().linkDistance).toBe(80);
  });
});
