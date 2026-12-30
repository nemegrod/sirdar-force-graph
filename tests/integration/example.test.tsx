/** The example: its data, its filter, its line and its 3D, and its second page. */
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../examples/sirdarstore/App.js';
import { fakeImages } from '../helpers/fake-image.js';
import { offerWebGL2 } from '../helpers/fake-stage-3d.js';
import { at, marked, names, node, settled } from '../helpers/page.js';
import { button, flush, watchErrors } from '../helpers/react.js';
import { isUnavailable, viewButton } from '../helpers/view-card.js';
import { LOADED } from '../helpers/setup.js';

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
  await act(() => vi.waitFor(() => expect(names()).toHaveLength(6), LOADED));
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
    vi.waitFor(
      () => expect(drawn.pictures.at(-1)?.scenes.length).toBeGreaterThan(0),
      LOADED,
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

it('has a second page that shows what else a node can have', async () => {
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  const warn = vi.spyOn(console, 'warn');
  const images = fakeImages();
  const choose = async (section: string, count: number) => {
    fireEvent.click(button(section));
    await act(() => vi.waitFor(() => expect(names()).toHaveLength(count)));
    await flush();
  };
  await act(() => import('../../examples/sirdarstore/additions.js'));
  await choose('Icons', 6);
  expect(document.querySelectorAll('.sfg-node-form')).not.toHaveLength(0);

  await choose('Borders and pins', 5);
  expect(document.querySelectorAll('.sfg-node-border')).toHaveLength(4);
  fireEvent.click(node('Hollow'), { detail: 1 });
  await flush();
  fireEvent.click(button('Pin the selected node'));
  await flush();
  expect(marked('is-pinned')).toEqual(['Hollow']);

  await choose('Images', 5);
  const [landscape, missing, ...more] = images.asked();
  expect(more).toEqual([]);
  expect(landscape).toBe(new URL('additions-image.svg', document.baseURI).href);
  images.load(landscape!);
  images.fail(missing!);
  await act(() =>
    vi.waitFor(() =>
      expect(document.querySelectorAll('.sfg-node-image')).toHaveLength(4),
    ),
  );
  expect(node('Missing').querySelector('image')).toBeNull();

  await choose('Marks on links', 4);
  const marks = document.querySelectorAll('.sfg-link-mark');
  expect(marks).toHaveLength(5);
  expect([...marks].map((each) => each.textContent).join('')).toBe('to do');

  await choose('Levels', 9);
  await settled();
  const rows = ['Food', 'Fruit', 'Apple', 'Not sorted'].map((n) => at(n)[1]);
  rows.slice(1).forEach((y, i) => expect(y).toBeGreaterThan(rows[i]! + 20));

  const expand = async (name: string) => {
    fireEvent.contextMenu(node(name));
    await flush();
    fireEvent.click(screen.getByRole('menuitem', { name: /^Expand/ }));
    await flush();
  };
  await choose('Limit: make room', 6);
  await expand('Library');
  fireEvent.click(button('Make room'));
  await flush();
  expect(names()).toEqual(
    ['Atlas', 'Cookbook', 'Library', 'Novel', 'Park', 'Town'].sort(),
  );

  await choose('Limit: only focus helps', 5);
  await expand('Red gate');
  expect(isUnavailable(button('Make room'))).toBe(true);
  fireEvent.click(button('Focus on the node instead'));
  await flush();
  expect(names()).toEqual(
    ['Bench', 'Fountain', 'Red gate', 'White gate', 'Yellow gate'].sort(),
  );

  await choose('Several selected nodes', 8);
  const trees = ['Oak', 'Ash', 'Elm', 'Fir', 'Pine'];
  for (const tree of [...trees, 'Larch']) {
    fireEvent.click(node(tree), { detail: 1, shiftKey: true });
    await flush();
  }
  const told = document.querySelector('aside output')!.textContent;
  expect(told).toBe(`Selected: ${trees.join(', ')}`);
  expect(screen.getByText('At most 5 nodes can be selected')).toBeTruthy();
  fireEvent.click(button('Pin all selected'));
  await flush();
  expect(marked('is-pinned')).toEqual([...trees].sort());

  offerWebGL2();
  await choose('3D', 5);
  fireEvent.click(viewButton('3D view'));
  await act(() =>
    vi.waitFor(() =>
      expect(drawn.pictures.at(-1)?.scenes.length).toBeGreaterThan(0),
    ),
  );
  const solids = [...drawn.pictures.at(-1)!.solids.at(-1)!.keys()];
  const kinds = solids.map(({ kind }) => kind);
  expect(kinds.filter((kind) => kind === 'tile')).toHaveLength(2);
  expect(kinds.filter((kind) => kind === 'mesh').length).toBeGreaterThan(1);
  expect(warn).not.toHaveBeenCalled();
  app.remove();
  vi.unstubAllGlobals();
});
