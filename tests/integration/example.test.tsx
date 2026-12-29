/** The example: its data, its filter, its line and its 3D. */
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../examples/sirdarstore/App.js';
import { names, node } from '../helpers/page.js';
import { button, flush, watchErrors } from '../helpers/react.js';
import { viewButton } from '../helpers/view-card.js';

beforeEach(watchErrors);

const LICENCES = ['Apache-2.0', 'MIT'];
const OTHERS = ['Graph store', 'Oxigraph', 'SPARQL', 'Sirdarstore'];
const box = () => screen.getByRole('checkbox', { name: 'Licences' });
const line = () => document.querySelector('header output')!.textContent;

async function open() {
  render(<App />);
  await act(() => vi.waitFor(() => expect(names()).toHaveLength(6)));
  await flush();
}

it('draws its data, 3D included', async () => {
  await open();
  expect(names().sort()).toEqual([...LICENCES, ...OTHERS].sort());
  expect(document.querySelectorAll('path.sfg-link')).toHaveLength(9);
  expect(node('Graph store').querySelector('rect')).not.toBeNull();
  for (const store of ['Sirdarstore', 'Oxigraph']) {
    const forms =
      node(store).querySelectorAll<SVGPathElement>('.sfg-node-form');
    expect([...forms].map(({ style }) => style.fill)).toEqual([
      'rgb(62, 111, 163)',
      'rgb(242, 193, 78)',
    ]);
  }
  expect(viewButton('3D view')).toBeTruthy();
});

it('names the selected node', async () => {
  await open();
  expect(line()).toBe('No node is selected');
  fireEvent.click(node('SPARQL'), { detail: 1 });
  await flush();
  expect(line()).toBe('Selected: SPARQL');
});

it('filters the licences, and "Show it" brings them back', async () => {
  await open();
  fireEvent.click(box());
  await flush();
  expect(names().sort()).toEqual(OTHERS);

  const field = screen.getByRole('combobox', { name: 'Search nodes' });
  fireEvent.change(field, { target: { value: 'mit' } });
  await flush();
  fireEvent.keyDown(field, { key: 'Enter' });
  await flush();
  fireEvent.click(button('Show it'));
  await flush();
  expect(names()).toContain('MIT');
  expect(box()).toHaveProperty('checked', true);
});
