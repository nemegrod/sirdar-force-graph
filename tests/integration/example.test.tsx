/** The example: its data, its filter, its line and its 3D. */
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../examples/sirdarstore/App.js';
import { offerWebGL2 } from '../helpers/fake-stage-3d.js';
import { names, node } from '../helpers/page.js';
import { button, flush, watchErrors } from '../helpers/react.js';
import { viewButton } from '../helpers/view-card.js';

const drawn = vi.hoisted(() => ({
  pictures: [] as import('../helpers/fake-stage-3d.js').FakePicture[],
}));
// The 3D of the package, with a picture that records instead of WebGL.
vi.mock('sirdar-force-graph/3d', async () => {
  const fake = await import('../helpers/fake-stage-3d.js');
  const { load3D, pictures } = fake.recordedGraph3D();
  drawn.pictures = pictures;
  return load3D();
});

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
  expect(node('SPARQL').querySelector('circle.sfg-node-shape')).not.toBeNull();
  expect(viewButton('3D view')).toBeTruthy();
});

it('shows both stores as tiles and SPARQL as a crystal in 3D', async () => {
  offerWebGL2();
  await open();
  fireEvent.click(viewButton('3D view'));
  await act(() =>
    vi.waitFor(() =>
      expect(drawn.pictures.at(-1)?.scenes.length).toBeGreaterThan(0),
    ),
  );
  const picture = drawn.pictures.at(-1)!;
  const uses = [...picture.solids.at(-1)!];
  expect(uses).toHaveLength(2);
  const use = uses.find(([{ kind }]) => kind === 'tile');
  const mesh = uses.find(([{ kind }]) => kind === 'mesh')!;
  expect(mesh[0].colours).toEqual(['#4e8a57']);
  expect(mesh[0].positions).toHaveLength(8 * 9);
  expect(mesh[1].nodes).toBe(1);
  expect(use![1].nodes).toBe(2);
  const { bodies } = picture.scenes.at(-1)!;
  expect(bodies.filter(({ solid }) => solid === use![0])).toHaveLength(2);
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
