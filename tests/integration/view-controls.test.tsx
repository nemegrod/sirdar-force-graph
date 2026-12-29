/** The card of buttons at the bottom right. */
import { fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { camera, drag } from '../helpers/page.js';
import { button, flush, show, watchErrors } from '../helpers/react.js';
import {
  isUnavailable,
  layoutButton,
  viewButton,
  viewCard,
} from '../helpers/view-card.js';

beforeEach(watchErrors);

const load3D = () => new Promise<never>(() => {});
const labels = () =>
  [...viewCard().querySelectorAll('.sfg-view-controls > button')].map((each) =>
    each.getAttribute('aria-label'),
  );

describe('the control card', () => {
  it('has its buttons in order, in a named region and group', async () => {
    await show({ load3D });
    expect(labels()).toEqual([
      'Zoom in',
      'Zoom out',
      'Fit',
      'Centre view',
      'Unpin all',
      '3D view',
      'Settings',
      'Layout: Force',
    ]);
    expect(
      within(viewCard()).getByRole('group', { name: 'View controls' }),
    ).toBeTruthy();
    expect(isUnavailable(viewButton('3D view'))).toBe(false);
  });

  it('has no 3D button without `load3D`', async () => {
    await show();
    expect(screen.queryByRole('button', { name: '3D view' })).toBeNull();
  });

  it.each([
    [['zoom'] as const, ['Zoom in', 'Zoom out']],
    [['layout', 'fit'] as const, ['Fit', 'Centre view', 'Layout: Force']],
  ])('has the buttons of %j only', async (controls, expected) => {
    await show({ controls });
    expect(labels()).toEqual(expected);
  });

  it.each([false, [] as const] as const)(
    'is left out for %j',
    async (controls) => {
      await show({ controls });
      expect(
        screen.queryByRole('region', { name: 'Settings and view' }),
      ).toBeNull();
    },
  );

  it('zooms, fits and unpins', async () => {
    await show();
    const start = camera().k;
    fireEvent.click(button('Zoom in'));
    await flush();
    expect(camera().k).toBeGreaterThan(start);
    fireEvent.click(button('Zoom out'));
    fireEvent.click(button('Fit'));
    await flush();
    expect(camera().k).toBeCloseTo(start);

    expect(isUnavailable(viewButton('Unpin all'))).toBe(true);
    await drag('Oven', 100, 80);
    await flush();
    expect(isUnavailable(viewButton('Unpin all'))).toBe(false);
    viewButton('Unpin all').focus();
    fireEvent.click(viewButton('Unpin all'));
    await flush();
    expect(isUnavailable(viewButton('Unpin all'))).toBe(true);
    expect(document.activeElement).toBe(viewButton('Unpin all'));
  });

  it('is unavailable while waiting, without reasons', async () => {
    const user = userEvent.setup();
    const view = await show({ status: 'waiting', load3D });
    for (const each of viewCard().querySelectorAll('button')) {
      expect(isUnavailable(each)).toBe(true);
      expect(each.hasAttribute('aria-describedby')).toBe(false);
    }
    await user.click(viewButton('Settings'));
    await user.click(layoutButton());
    await flush();
    expect(view.graph.state().open).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
