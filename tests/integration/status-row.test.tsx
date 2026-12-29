/** The status row and the focus it tells of. */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { names, node, svg } from '../helpers/page.js';
import { button, flush, show, watchErrors } from '../helpers/react.js';

beforeEach(watchErrors);

const region = () => screen.queryByRole('region', { name: 'Status' });
const paragraphs = () =>
  [...document.querySelectorAll('.sfg-status-messages p')].map(
    (p) => p.textContent,
  );
const pills = () =>
  [...document.querySelectorAll('.sfg-pill')].map((each) => each.textContent);
const live = () => document.querySelector('.sfg-status')!;

async function command(run: () => void) {
  act(run);
  await flush();
}

describe('the status row', () => {
  it('is a live region always, a card only with content, first in order', async () => {
    const user = userEvent.setup();
    const view = await show();
    expect(live().getAttribute('aria-live')).toBe('polite');
    expect(region()).toBeNull();
    const kept = live();

    await command(() => view.graph.focus('mixer'));
    expect(region()).not.toBeNull();
    expect(live()).toBe(kept);
    await user.tab();
    expect(document.activeElement).toBe(button('Show full graph'));
    await user.tab();
    expect(document.activeElement!.closest('svg')).toBe(svg());
  });

  it('counts, brings all back and hands focus to the graph', async () => {
    const view = await show();
    await command(() => {
      view.graph.hide('oven');
      view.graph.remove('cooler');
    });
    expect(pills()).toEqual(['1 hidden', '1 removed']);
    const all = within(region()!).getByRole('button', {
      name: 'Bring all back',
    });
    all.focus();
    fireEvent.click(all);
    await flush();
    expect(region()).toBeNull();
    expect(names()).toContain('Cooler');
    expect(document.activeElement!.closest('svg')).toBe(svg());
  });

  it('says what is focused on and why the root is away', async () => {
    const view = await show();
    await command(() => view.graph.focus('mixer'));
    expect(paragraphs()).toEqual(['Focused on Mixer']);
    await command(() => view.graph.hide('mixer'));
    expect(paragraphs()).toEqual(['Focused on Mixer (hidden)']);
    await command(() => {
      view.graph.showFullGraph();
      view.graph.focus('mixer');
    });
    await command(() => view.graph.remove('mixer'));
    expect(paragraphs()).toEqual(['Focused on Mixer (removed)']);
    fireEvent.click(button('Show full graph'));
    await flush();
    expect(paragraphs()).toEqual([]);
  });

  it('says that there are no neighbours, or how many are filtered', async () => {
    const view = await show();
    await command(() => view.graph.focus('spare'));
    expect(paragraphs()).toEqual(['Focused on Spare part no neighbours']);
    await command(() => view.graph.focus('mixer'));
    await view.set({ isVisible: (each) => each.id !== 'oven' });
    expect(paragraphs()).toEqual(['Focused on Mixer 1 filtered out']);
  });

  it('cuts a long name, whole in the tooltip and for a reader', async () => {
    const view = await show({ settings: { labels: { maxLength: 3 } } });
    await command(() => view.graph.focus('mixer'));
    const name = document.querySelector('.sfg-focus-subject strong')!;
    expect(name.getAttribute('title')).toBe('Mixer');
    expect(name.querySelector('bdi')!.textContent).toBe('Mix…');
    expect(name.querySelector('.sfg-visually-hidden')!.textContent).toBe(
      'Mixer',
    );
  });

  it('shows a notice alone and in the words of the application', async () => {
    const view = await show({
      settings: { texts: { nothingToCollapseNotice: 'Inget' } },
    });
    await command(() => view.graph.collapse('mixer'));
    expect(paragraphs()).toEqual(['Inget']);
  });

  it('tells the number when more nodes are selected than may be', async () => {
    const view = await show({ settings: { selection: { max: 2 } } });
    await command(() =>
      view.graph.selectNodes(['mixer', 'oven', 'cooler', 'spare']),
    );
    expect(paragraphs()).toEqual(['At most 2 nodes can be selected']);
    expect(view.graph.state().selected).toEqual([]);
  });

  it('keeps the focus after the focus ends by the cross', async () => {
    await show();
    node('Mixer').focus();
    fireEvent.keyDown(node('Mixer'), { key: 'f' });
    await flush();
    button('Show full graph').focus();
    fireEvent.click(button('Show full graph'));
    await flush();
    expect(document.activeElement!.closest('svg')).toBe(svg());
  });
});
