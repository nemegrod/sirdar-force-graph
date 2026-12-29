/** The settings popover. */
import { act, fireEvent, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LayoutEngine } from '../../src/core/stage/layout-engine.js';
import { places, settled } from '../helpers/page.js';
import {
  button,
  flush,
  rightClick,
  show,
  watchErrors,
} from '../helpers/react.js';
import { settingsDialog, viewButton } from '../helpers/view-card.js';

beforeEach(watchErrors);

async function openSettings() {
  fireEvent.click(viewButton('Settings'));
  await flush();
}
const toggle = (name: string) =>
  screen.getByRole<HTMLInputElement>('switch', { name });
const slider = (name: string) =>
  screen.getByRole<HTMLInputElement>('slider', { name });

describe('the settings popover', () => {
  it('holds two switches and two sliders, the first switch focused', async () => {
    await show();
    await openSettings();

    expect(viewButton('Settings').getAttribute('aria-expanded')).toBe('true');
    expect(viewButton('Settings').getAttribute('aria-controls')).toBe(
      settingsDialog()!.id,
    );
    expect(document.activeElement).toBe(toggle('Node labels'));
    expect(toggle('Node labels').checked).toBe(true);
    expect(toggle('Link labels').checked).toBe(false);
    expect(slider('Link distance').value).toBe('80');
    expect([
      slider('Repulsion').min,
      slider('Repulsion').max,
      slider('Repulsion').step,
      slider('Repulsion').value,
    ]).toEqual(['50', '800', '50', '300']);
  });

  it('changes the graph and stays open', async () => {
    const view = await show();
    await openSettings();
    fireEvent.click(toggle('Link labels'));
    await flush();
    expect(toggle('Link labels').checked).toBe(true);
    expect(view.graph.state().linkLabels).toBe(true);

    fireEvent.input(slider('Link distance'), { target: { value: '150' } });
    expect(slider('Link distance').value).toBe('150');
    await flush();
    expect(view.graph.state().linkDistance).toBe(150);
    expect(slider('Link distance').value).toBe('150');
    fireEvent(slider('Link distance'), new Event('change', { bubbles: true }));
    await flush();
    expect(settingsDialog()).not.toBeNull();
  });

  it('takes its ranges and words from the settings, also later', async () => {
    const view = await show();
    await openSettings();
    await view.set({
      settings: {
        sliders: { repulsion: { min: 100, max: 500, step: 100 } },
        texts: { repulsion: 'Push' },
      },
    });
    expect([slider('Push').min, slider('Push').max]).toEqual(['100', '500']);
  });

  it('closes on its button, on Escape, outside and for a menu', async () => {
    const user = userEvent.setup();
    await show();
    await openSettings();
    fireEvent.click(viewButton('Settings'));
    await flush();
    expect(settingsDialog()).toBeNull();

    await openSettings();
    await user.keyboard('{Escape}');
    await flush();
    expect(settingsDialog()).toBeNull();
    expect(document.activeElement).toBe(button('Settings'));

    await openSettings();
    fireEvent.pointerDown(document.body);
    await flush();
    expect(settingsDialog()).toBeNull();

    await openSettings();
    fireEvent(window, new Event('resize'));
    fireEvent(window, new Event('wheel'));
    await flush();
    expect(settingsDialog()).not.toBeNull();
    await rightClick('Mixer');
    expect(settingsDialog()).toBeNull();
    expect(screen.getByRole('menu')).toBeTruthy();
  });
});

describe('the return from a focus', () => {
  /** Waits for the end of the layout run, and for what React draws then. */
  const atRest = async () => {
    await act(() => settled());
    await flush();
  };

  it.each([
    ['restores the full graph as it was', false, []],
    ['arranges the full graph again after a change of a slider', true, [0.3]],
  ])('%s', async (_, slides, heats) => {
    const { graph } = await show();
    await atRest();
    const before = places();
    act(() => graph.focus('mixer'));
    await atRest();
    if (slides) act(() => graph.setLinkDistance(150));
    await atRest();
    const heat = vi.spyOn(LayoutEngine.prototype, 'heat');

    act(() => graph.showFullGraph());
    await atRest();

    expect(heat.mock.calls.map(([alpha]) => alpha)).toEqual(heats);
    if (slides) expect(places()).not.toEqual(before);
    else expect(places()).toEqual(before);
  });
});
