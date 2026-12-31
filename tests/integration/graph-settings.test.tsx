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

/** The value as text beside the label, and as it is spoken. */
const told = (name: string) => [
  slider(name).closest('.sfg-slider')!.querySelector('.sfg-slider-value')!
    .textContent,
  slider(name).getAttribute('aria-valuetext'),
];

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
    const names = [...document.querySelectorAll('.sfg-slider label')];
    expect(names.map((name) => name.textContent)).toEqual([
      'Text size',
      'Link distance',
      'Repulsion',
    ]);
    expect(told('Text size')).toEqual(['1×', '1×']);
    expect(told('Link distance')).toEqual(['1×', '1×']);
    expect([
      slider('Repulsion').min,
      slider('Repulsion').max,
      slider('Repulsion').step,
      slider('Repulsion').value,
      // From 50 to 800 in steps of 50, and 300 is the fifth of them.
    ]).toEqual(['0', '15', '1', '5']);
  });

  it('changes the graph and stays open', async () => {
    const view = await show();
    await openSettings();
    fireEvent.click(toggle('Link labels'));
    await flush();
    expect(toggle('Link labels').checked).toBe(true);
    expect(view.graph.state().linkLabels).toBe(true);

    fireEvent.input(slider('Link distance'), { target: { value: '12' } });
    expect(slider('Link distance').value).toBe('12');
    await flush();
    expect(view.graph.state().linkDistance).toBe(150);
    expect(slider('Link distance').value).toBe('12');
    expect(told('Link distance')).toEqual(['1.88×', '1.88×']);
    fireEvent(slider('Link distance'), new Event('change', { bubbles: true }));
    await flush();
    expect(settingsDialog()).not.toBeNull();
  });

  it('sizes the text of the graph while the thumb moves', async () => {
    const view = await show();
    await openSettings();
    // From 8 px in steps of 1, so that 36 px is the last.
    fireEvent.input(slider('Text size'), { target: { value: '28' } });
    await flush();
    expect(told('Text size')).toEqual(['3×', '3×']);
    expect(view.graph.state().textSize).toBe(36);
    const svg = document.querySelector<SVGElement>('.sfg-svg')!;
    expect(svg.style.fontSize).toBe('36px');
    expect(settingsDialog()!.getAttribute('style') ?? '').not.toContain('font');
  });

  it('shows the size that the graph has, also when it took another', async () => {
    const sheet = document.createElement('style');
    const variable = (px: number) => {
      sheet.textContent = `.sfg-stage { font-size: ${px}px }`;
    };
    document.head.append(sheet);
    variable(12.8);
    const { graph } = await show();
    await openSettings();
    const last = slider('Text size').max;
    const slide = async (value: string) => {
      fireEvent.input(slider('Text size'), { target: { value } });
      await flush();
    };
    // Changed with no render: the slider still counts from 12.8 px.
    variable(16);
    await slide('20');
    expect(graph.state().textSize).toBe(28);
    expect(told('Text size')).toEqual(['1.75×', '1.75×']);
    act(() => graph.resetLayout());
    await flush();
    expect(told('Text size')).toEqual(['1×', '1×']);

    // It may even stay what it was.
    await slide(last);
    expect(graph.state().textSize).toBe(36);
    variable(12.8);
    await slide(String(Number(slider('Text size').max) - 1));
    expect(told('Text size')[0]).toBe(
      `${Number((graph.state().textSize / 12.8).toFixed(2))}×`,
    );
    sheet.remove();
  });

  it('takes its ranges and words from the settings, also later', async () => {
    const view = await show();
    await openSettings();
    await view.set({
      settings: {
        sliders: {
          linkDistance: { min: 35, normal: 100, max: 400, step: 50 },
          repulsion: { min: 100, max: 500, step: 100 },
        },
        texts: { repulsion: 'Push' },
      },
    });
    expect([slider('Push').max, slider('Push').value]).toEqual(['4', '2']);
    // 35, 50, 100, which is 1x, and 150.
    const values = [];
    for (const value of ['0', '1', '3', '2']) {
      fireEvent.input(slider('Link distance'), { target: { value } });
      await flush();
      values.push([view.graph.state().linkDistance, told('Link distance')[0]]);
    }
    expect(values).toEqual([
      [35, '0.35×'],
      [50, '0.5×'],
      [150, '1.5×'],
      [100, '1×'],
    ]);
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
