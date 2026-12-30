/** The node menu of the React component. */
import { act, fireEvent, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { names, node } from '../helpers/page.js';
import {
  flush,
  menu,
  rightClick,
  row,
  rowName,
  rows,
  show,
  watchErrors,
} from '../helpers/react.js';

beforeEach(watchErrors);

const lines = () =>
  rows().map((each) => [
    rowName(each),
    each.querySelector('.sfg-menu-description')!.textContent,
    each.getAttribute('aria-disabled'),
  ]);
const dividers = () => menu()!.querySelectorAll('[role="separator"]').length;

describe('the node menu', () => {
  it('names the node and has the five rows with keys and lines', async () => {
    await show();
    await rightClick('Mixer');

    expect(
      screen.getByRole('menu', { name: 'Actions for Mixer' }),
    ).toBeTruthy();
    expect((menu() as HTMLElement).style.width).toBe('240px');
    expect(lines()).toEqual([
      ['Focus', 'Show only this node and its neighbours.', null],
      ['Expand', 'All neighbours are shown.', 'true'],
      ['Collapse', 'No neighbour to collapse.', 'true'],
      ['Hide', 'Until a neighbour is expanded.', null],
      ['Remove', 'Until all are brought back.', null],
    ]);
    expect(
      rows().map((each) => each.querySelector('.sfg-menu-key')!.textContent),
    ).toEqual(['F', 'E', 'C', 'H', 'Del']);
    expect(dividers()).toBe(2);
    expect(document.activeElement).toBe(rows()[0]);
    expect(node('Mixer').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('says that a node has no neighbours', async () => {
    await show();
    await rightClick('Spare part');
    expect(lines()[1]).toEqual(['Expand', 'No neighbours.', 'true']);
  });

  it('does what a row says, and nothing for an unavailable one', async () => {
    const view = await show();
    await rightClick('Mixer');
    fireEvent.click(row('Expand'));
    await flush();
    expect(menu()).not.toBeNull();

    fireEvent.click(row('Hide'));
    await flush();
    expect(menu()).toBeNull();
    expect(names()).not.toContain('Mixer');
    expect(view.graph.state().open).toBeNull();
  });

  it('has the rows of `menu` in their order, a divider between groups', async () => {
    await show({ menu: ['remove', 'focus'] });
    await rightClick('Mixer');
    expect(rows().map(rowName)).toEqual(['Focus', 'Remove']);
    expect(dividers()).toBe(1);
  });

  it('starts without a divider when the first group is empty', async () => {
    await show({ menu: ['collapse'] });
    await rightClick('Mixer');
    expect(rows().map(rowName)).toEqual(['Collapse']);
    expect(dividers()).toBe(0);
  });

  it('is not there with no actions, and nodes announce none', async () => {
    await show({ menu: false });
    await rightClick('Mixer');
    expect(menu()).toBeNull();
    expect(node('Mixer').hasAttribute('aria-haspopup')).toBe(false);
  });

  it('leaves the request to the application when turned off', async () => {
    const asked = vi.fn();
    const view = await show({
      nodeMenu: false,
      onNodeMenu: asked,
      settings: { selection: { max: 2 } },
    });
    await rightClick('Mixer');
    act(() => view.graph.selectNodes(['mixer', 'oven']));
    await rightClick('Mixer');

    expect(menu()).toBeNull();
    const mixer = expect.objectContaining({ id: 'mixer' }) as unknown;
    expect(asked.mock.calls).toEqual([
      [mixer, { x: 100, y: 100 }, { inSelection: false }],
      [mixer, { x: 100, y: 100 }, { inSelection: true }],
    ]);
    expect(view.graph.state().open).toBeNull();
    expect(node('Mixer').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('closes on Escape and Tab, focus back, and on a press outside', async () => {
    const user = userEvent.setup();
    await show();
    for (const press of ['{Escape}', '{Tab}']) {
      node('Mixer').focus();
      await rightClick('Mixer');
      await user.keyboard(press);
      await flush();
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(node('Mixer'));
    }
    await rightClick('Mixer');
    fireEvent.pointerDown(document.body);
    await flush();
    expect(menu()).toBeNull();
  });

  it.each(['wheel', 'resize'])('closes on %s', async (type) => {
    await show();
    await rightClick('Mixer');
    fireEvent(window, new Event(type));
    await flush();
    expect(menu()).toBeNull();
  });
});
