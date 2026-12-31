/** What the React component shows of the node limit. */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ForceGraphProps } from '../../src/react/index.js';
import { fifty } from '../helpers/graphs.js';
import { button, flush, show, watchErrors } from '../helpers/react.js';
import { settingsDialog, viewButton } from '../helpers/view-card.js';

beforeEach(watchErrors);

const limited = (
  nodes: number,
  more: Partial<ForceGraphProps> = {},
): Partial<ForceGraphProps> => ({
  ...fifty(),
  settings: { sliders: { limit: { normal: nodes } } },
  ...more,
});
const pills = () =>
  [...document.querySelectorAll('.sfg-status .sfg-pill')].map(
    (each) => each.textContent,
  );
const question = () => screen.queryByRole('dialog', { name: /^Expand / });
const said = () =>
  [...question()!.querySelectorAll('p')].map((p) => p.textContent);
const answers = () =>
  within(question()!)
    .getAllByRole('button')
    .map((each) => each.textContent);

async function command(run: () => void) {
  act(run);
  await flush();
}
async function press(name: string | RegExp) {
  fireEvent.pointerDown(button(name));
  fireEvent.click(button(name));
  await flush();
}

describe('the status row and the slider', () => {
  it('tell how many are shown, before the hidden ones', async () => {
    const { graph } = await show(limited(20));
    expect(pills()).toEqual(['Limit: 20 of 50 nodes']);
    expect(screen.queryByRole('button', { name: 'Bring all back' })).toBeNull();
    await command(() => graph.hide('n5'));
    expect(pills()).toEqual(['Limit: 19 of 49 nodes', '1 hidden']);
    await press('Bring all back');
    expect(pills()).toEqual(['Limit: 20 of 50 nodes']);
  });

  it('take a value when the slider is let go', async () => {
    const { graph } = await show(limited(20));
    fireEvent.click(viewButton('Settings'));
    await flush();
    const slider = screen.getByRole<HTMLInputElement>('slider', {
      name: 'Node limit',
    });
    const spoken = () => slider.getAttribute('aria-valuetext');
    expect([slider.value, spoken()]).toEqual(['0', '20']);
    // Steps of 100 from 20 on.
    fireEvent.input(slider, { target: { value: '1' } });
    await flush();
    expect([slider.value, spoken()]).toEqual(['1', '120']);
    expect(graph.state().limit?.nodes).toBe(20);
    fireEvent(slider, new Event('change', { bubbles: true }));
    await flush();
    expect(graph.state().limit).toEqual({ nodes: 120, over: 0 });
    expect(pills()).toEqual([]);
    expect(spoken()).toBe('120');

    // Between two stops: the number is the true one.
    await command(() => graph.setLimit(37));
    expect([slider.value, spoken()]).toEqual(['0', '37']);
    fireEvent.input(slider, { target: { value: '1' } });
    fireEvent.input(slider, { target: { value: '0' } });
    await flush();
    expect(spoken()).toBe('37');
  });

  it('are as they were without a limit', async () => {
    const { graph } = await show(fifty());
    await command(() => graph.hide('n5'));
    expect(document.querySelector('.sfg-status-counts')!.className).toBe(
      'sfg-status-counts',
    );
    expect(pills()).toEqual(['1 hidden']);
    fireEvent.click(viewButton('Settings'));
    await flush();
    expect(screen.getAllByRole('slider')).toHaveLength(3);
    await command(() => graph.expand('n13'));
    expect(question()).toBeNull();
  });
});

describe('the question', () => {
  it('names the node and the numbers, and does what is answered', async () => {
    const { graph } = await show(limited(20));
    await command(() => graph.expand('n13'));
    expect(question()!.getAttribute('aria-labelledby')).toBe(
      screen.getByRole('heading', { name: 'Expand n13?' }).id,
    );
    expect(said()).toEqual([
      'This adds 10 nodes, past the limit of 20.',
      'Hides 10 nodes with a single link.',
    ]);
    expect(answers()).toEqual([
      'Make room',
      'Focus on the node instead',
      'Cancel',
    ]);
    await press('Cancel');
    expect(question()).toBeNull();
    expect(graph.state().hidden).toBe(0);

    await command(() => graph.expand('n13'));
    await press('Make room');
    expect(question()).toBeNull();
    expect(pills()).toEqual(['Limit: 20 of 40 nodes', '10 hidden']);

    await command(() => graph.expand('n0'));
    await press('Focus on the node instead');
    expect(question()).toBeNull();
    expect(graph.state().focus?.node.id).toBe('n0');
  });

  it('tells how many find room, and when nobody can make way', async () => {
    const { graph } = await show(limited(14, { menu: ['expand'] }));
    await command(() => {
      for (let i = 3; i < 13; i += 1) graph.remove(`n${i}`);
      graph.setLimit(4);
      graph.expand('n13');
    });
    expect(said()).toEqual([
      'This adds 10 nodes, past the limit of 4. Only 2 of them find room.',
      'Hides 2 nodes with a single link.',
    ]);
    // Without the action "focus" there is no such answer.
    expect(answers()).toEqual(['Make room', 'Cancel']);

    await command(() => {
      graph.setLimit(2);
      graph.show('n13');
      graph.expand('n13');
    });
    expect(said()[1]).toBe('No node can make way.');
    expect(button('Make room').getAttribute('aria-disabled')).toBe('true');
    expect(question()!.querySelector('.sfg-button-primary')).toBeNull();
    await press('Make room');
    expect(question()).not.toBeNull();
  });

  it('goes at a press on a card, which does its work', async () => {
    const { graph } = await show(limited(20));
    await command(() => graph.expand('n13'));
    fireEvent.pointerDown(question()!);
    await flush();
    expect(question()).not.toBeNull();
    await press('Settings');
    expect(question()).toBeNull();
    expect(settingsDialog()).not.toBeNull();
    // It takes the place of what is open.
    await command(() => graph.expand('n13'));
    expect(settingsDialog()).toBeNull();
    expect(question()).not.toBeNull();
  });

  it('is in the words of the application, with the label cut', async () => {
    const { graph } = await show(
      limited(20, {
        settings: {
          sliders: { limit: { normal: 20 } },
          labels: { maxLength: 2 },
          texts: { limitQuestion: (name) => `Expand ${name} nu?` },
        },
      }),
    );
    await command(() => graph.expand('n13'));
    const heading = within(question()!).getByRole('heading');
    expect(heading.textContent).toBe('Expand n1… nu?');
    expect(heading.title).toBe('n13');
  });

  it('can be left to the application', async () => {
    const { graph } = await show(limited(20, { limitQuestion: false }));
    await command(() => graph.expand('n13'));
    expect(question()).toBeNull();
    // A press on what the application draws leaves the question to it.
    fireEvent.pointerDown(document.body);
    await flush();
    expect(graph.state().expansion).toMatchObject({ adds: 10 });
    await command(() => graph.answerExpansion('makeRoom'));
    expect(graph.state()).toMatchObject({ expansion: null, hidden: 10 });
  });
});

it('the search says that a node is over the limit, and shows it', async () => {
  const { graph } = await show(limited(20));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'n45' } });
  await flush();
  const found = screen.getByRole('option');
  expect(found.textContent).toContain('Over the limit');
  fireEvent.click(found);
  await flush();
  await press('Show it');
  expect(graph.node('n45')!.shown).toBe(true);
});
