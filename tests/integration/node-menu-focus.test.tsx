/** Keyboard focus and keys in the node menu. */
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { marked, names, node } from '../helpers/page.js';
import {
  flush,
  menu,
  rightClick,
  rows,
  show,
  watchErrors,
} from '../helpers/react.js';

beforeEach(watchErrors);

describe('the keys of the node menu', () => {
  it('opens by the menu key, moves with wrap and reaches nothing else', async () => {
    const user = userEvent.setup();
    await show();
    node('Mixer').focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    await flush();
    expect(menu()!.getAttribute('aria-label')).toBe('Actions for Mixer');
    const at = () => rows().indexOf(document.activeElement as HTMLElement);
    expect(at()).toBe(0);

    await user.keyboard('{ArrowUp}');
    expect(at()).toBe(4);
    await user.keyboard('{ArrowDown}');
    expect(at()).toBe(0);
    await user.keyboard('{End}');
    expect(at()).toBe(4);
    await user.keyboard('{Home}');
    expect(at()).toBe(0);
    await user.keyboard('h');
    await flush();
    expect(names()).toContain('Mixer');
    expect(menu()).not.toBeNull();

    await user.keyboard('{Enter}');
    await flush();
    expect(menu()).toBeNull();
    expect(names()).not.toContain('trolley');
    expect(document.activeElement).toBe(node('Mixer'));
  });

  it('is opened anew for another node', async () => {
    await show();
    await rightClick('Mixer');
    await rightClick('Oven');
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    expect(menu()!.getAttribute('aria-label')).toBe('Actions for Oven');
    expect(marked('is-selected')).toEqual([]);
  });
});
