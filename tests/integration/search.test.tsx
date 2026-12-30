/** The search card. */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ForceGraph } from '../../src/react/index.js';
import { svgShape } from '../../src/core/index.js';
import { bakery, handShape } from '../helpers/graphs.js';
import { STAGE_SIZE } from '../helpers/setup.js';
import { at, camera, marked, names, node } from '../helpers/page.js';
import { button, flush, show, watchErrors } from '../helpers/react.js';

beforeEach(watchErrors);

const card = () => screen.getByRole('region', { name: 'Search' });
const field = () =>
  screen.getByRole<HTMLInputElement>('combobox', { name: 'Search nodes' });
const options = () => within(card()).queryAllByRole('option');
const listed = () =>
  options().map(
    (each) => each.querySelector('.sfg-result-label')!.textContent!,
  );
const option = (name: string) => options()[listed().indexOf(name)]!;
const pill = (name: string) =>
  option(name).querySelector('.sfg-pill')?.textContent ?? null;
const current = () =>
  options().findIndex((o) => o.getAttribute('aria-selected') === 'true');
const message = () => card().querySelector<HTMLElement>('.sfg-search-hidden');
const reasons = () =>
  [...message()!.querySelectorAll('li')].map((li) => li.textContent);
const counts = () => card().querySelector('.sfg-search-counts')!.textContent;

/** Waits, since the layout settles in slices and the view is aimed at its end. */
async function expectCentred(name: string) {
  await vi.waitFor(
    () => {
      const { x, y, k } = camera();
      const [nx, ny] = at(name);
      expect(x + k * nx).toBeCloseTo(STAGE_SIZE.width / 2);
      expect(y + k * ny).toBeCloseTo(STAGE_SIZE.height / 2);
    },
    { timeout: 10000 },
  );
}

async function open(props: Parameters<typeof show>[0] = {}) {
  const view = await show(props);
  const user = userEvent.setup();
  const type = async (text: string) => {
    await user.type(field(), text);
    await flush();
  };
  const press = async (keys: string) => {
    await user.keyboard(keys);
    await flush();
  };
  const click = async (element: Element) => {
    await user.click(element);
    await flush();
  };
  return { view, user, type, press, click };
}

describe('the card', () => {
  it('lists hits with look and caption, and changes nothing', async () => {
    const data = bakery();
    const asking = svgShape(
      '<svg><path fill="currentColor" d="M0 0H9V9Z"/></svg>',
    );
    const { type } = await open({
      nodes: data.nodes.map((each) =>
        each.id === 'mixer'
          ? { ...each, caption: 'Machine', color: '#3e6fa3', pattern: 'dot' }
          : each.id === 'cooler'
            ? { ...each, shape: handShape(), color: 'teal' }
            : each.id === 'packer' || each.id === 'bakery'
              ? {
                  ...each,
                  shape: asking,
                  pattern: 'dot',
                  color: each.id === 'packer' ? '#00808040' : undefined,
                }
              : each,
      ),
    });
    const before = { view: camera(), names: names() };
    await type('ER');

    expect(listed()).toEqual(['Bakery', 'Cooler', 'Mixer', 'Packer', 'slicer']);
    const mixer = option('Mixer');
    expect(mixer.querySelector('.sfg-result-caption')!.textContent).toBe(
      'Machine',
    );
    const swatch = mixer.querySelector<HTMLElement>('.sfg-swatch-dot')!;
    expect(swatch.style.getPropertyValue('--sfgi-fill')).toBe('#3e6fa3');
    expect(swatch.style.visibility).toBe('');
    // Of a picture it shows only a colour that the node gives and the picture
    // asks for, without the pattern.
    const swatchOf = (name: string) =>
      option(name).querySelector<HTMLElement>('.sfg-swatch')!;
    expect(swatchOf('Cooler').style.visibility).toBe('hidden');
    expect(swatchOf('Bakery').style.visibility).toBe('hidden');
    const { style, className } = swatchOf('Packer');
    expect(style.visibility).toBe('');
    // As opaque as the picture.
    expect(style.getPropertyValue('--sfgi-fill')).toBe(
      'rgb(from #00808040 r g b / 1)',
    );
    expect(className).toBe('sfg-swatch');
    expect(field().getAttribute('aria-expanded')).toBe('true');
    expect(field().getAttribute('aria-activedescendant')).toBe(
      options()[0]!.id,
    );
    expect({ view: camera(), names: names() }).toEqual(before);
    expect(marked('is-selected')).toEqual([]);
  });

  it('says that nothing matches, and counts the rest beyond 50', async () => {
    const nodes = Array.from({ length: 53 }, (_, i) => ({
      id: `n${i}`,
      label: `Item ${i}`,
    }));
    const { type, user } = await open({ nodes, links: [] });
    await type('xyz');
    expect(within(card()).getByText('No nodes match.')).toBeTruthy();
    expect(field().getAttribute('aria-expanded')).toBe('false');
    await user.clear(field());
    await type('item');
    expect(options()).toHaveLength(50);
    expect(listed().slice(0, 3)).toEqual(['Item 0', 'Item 1', 'Item 2']);
    expect(
      within(card()).getByText('3 more. Type more to narrow.'),
    ).toBeTruthy();
  });

  it('chooses by pointer: highlights, selects and centres', async () => {
    const { type, click } = await open();
    const k = camera().k;
    await type('er');
    await click(option('Packer'));

    expect(marked('is-highlighted')).toEqual(['Packer']);
    expect(marked('is-selected')).toEqual(['Packer']);
    await expectCentred('Packer');
    expect(camera().k).toBeCloseTo(k);
    expect(options()).toEqual([]);
    expect(message()).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('chooses by keys, which wrap', async () => {
    const { type, press } = await open();
    await type('er');
    await press('{ArrowUp}');
    expect(current()).toBe(4);
    await press('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(current()).toBe(2);
    await press('{Enter}');
    expect(marked('is-highlighted')).toEqual(['Mixer']);
  });

  it('closes by Escape, clears by a second, and reopens at the top', async () => {
    const { type, press, click } = await open();
    await type('er');
    await press('{ArrowDown}{Escape}');
    expect(options()).toEqual([]);
    expect(field().value).toBe('er');
    await press('{ArrowDown}');
    expect(current()).toBe(0);
    await press('{Enter}{Escape}');
    expect(field().value).toBe('');
    expect(marked('is-highlighted')).toEqual([]);
    expect(marked('is-selected')).toEqual(['Bakery']);

    await type('oven{Enter}');
    await click(button('Clear search'));
    expect(field().value).toBe('');
    expect(marked('is-highlighted')).toEqual([]);
    expect(document.activeElement).toBe(field());
    expect(button('Clear search').getAttribute('aria-disabled')).toBe('true');
  });

  it('closes when focus leaves, and is the one part open', async () => {
    const { view, type, press, click } = await open();
    act(() => view.graph.open({ kind: 'settings' }));
    await flush();
    await click(field());
    await type('er');
    expect(view.graph.state().open).toEqual({ kind: 'search' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await press('{Tab}{Tab}{Tab}');
    expect(view.graph.state().open).toBeNull();
    expect(options()).toEqual([]);
  });

  it('keeps its keys from the graph', async () => {
    const { click, press } = await open();
    const before = { view: camera(), names: names() };
    await click(field());
    await press('+-0fe m{ArrowLeft}{Escape}{Escape}');
    expect({ view: camera(), names: names() }).toEqual(before);
  });

  it('counts what is shown of all', async () => {
    const { view } = await open();
    const all = counts();
    expect(all).toMatch(/^12 of 12 nodes · (\d+) of \1 links$/);
    act(() => view.graph.remove('oven'));
    await flush();
    expect(counts()).toMatch(/^11 of 12 nodes/);
  });

  it('is left out with search={false}, and waits disabled', async () => {
    const view = await show({ search: false });
    expect(screen.queryByRole('region', { name: 'Search' })).toBeNull();
    expect(view.graph.search('mix').matches.map((n) => n.id)).toEqual([
      'mixer',
    ]);
    view.unmount();
    await show({ status: 'waiting' });
    expect(field().disabled).toBe(true);
    expect(card().querySelector('.sfg-search-counts')).toBeNull();
  });
});

describe('a node that is not shown', () => {
  it('says why in order, and "Show it" focuses the node', async () => {
    const { view, type, press, click } = await open();
    act(() => view.graph.focus('mixer'));
    await flush();
    act(() => view.graph.hide('oven'));
    await flush();
    await type('packer');
    expect(pill('Packer')).toBe('Not in focus');
    await press('{Enter}');
    expect(message()!.textContent).toContain('Packer is not shown:');
    expect(message()!.closest('[aria-live="polite"]')).not.toBeNull();
    expect(reasons()).toEqual(['Not in focus']);

    await click(button('Show it'));
    expect(message()).toBeNull();
    expect(view.graph.state().focus).toBeNull();
    await expectCentred('Packer');
    expect(document.activeElement).toBe(node('Packer'));
  });

  it('has a sentence and no "Show it" when removed', async () => {
    const { view, type, press } = await open();
    act(() => view.graph.remove('oven'));
    await flush();
    await type('oven{ArrowDown}');
    expect(pill('Oven')).toBe('Removed');
    await press('{Enter}');
    expect(message()!.textContent).toBe(
      'Oven is removed. "Bring all back" brings it back.',
    );
    expect(screen.queryByRole('button', { name: 'Show it' })).toBeNull();
  });

  it("uses the application's words, and offers nothing without onReveal", async () => {
    const { type, press } = await open({
      isVisible: (each) => each.id !== 'oven',
      whyHidden: () => ['Cold'],
    });
    await type('oven');
    expect(pill('Oven')).toBe('Cold');
    await press('{Enter}');
    expect(reasons()).toEqual(['Cold']);
    expect(screen.queryByRole('button', { name: 'Show it' })).toBeNull();
  });

  it('asks the application, whose filter yields at once', async () => {
    const changes = vi.fn();
    function App() {
      const [all, setAll] = useState(false);
      return (
        <ForceGraph
          {...bakery()}
          isVisible={(each) => all || each.id !== 'oven'}
          onReveal={() => setAll(true)}
          onChange={(state) => changes(state.nodes.shown)}
        />
      );
    }
    render(<App />);
    await flush();
    const user = userEvent.setup();
    await user.type(field(), 'oven{Enter}');
    await flush();
    changes.mockClear();
    await user.click(button('Show it'));
    await flush();
    expect(names()).toContain('Oven');
    expect(changes.mock.calls).toEqual([[12]]);
    expect(message()).toBeNull();
    await expectCentred('Oven');
    expect(document.activeElement).toBe(node('Oven'));
  });

  it('shows the node when the filter yields later, else keeps saying', async () => {
    const onReveal = vi.fn();
    const { view, type, press, click } = await open({
      isVisible: (each) => each.id !== 'oven',
      onReveal,
    });
    await type('oven');
    await press('{Enter}');
    await click(button('Show it'));
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(reasons()).toEqual(['Filtered out']);
    await view.set({ isVisible: () => true, onReveal });
    expect(message()).toBeNull();
    await expectCentred('Oven');
  });
});

describe("with onChoose 'focus'", () => {
  const search = { onChoose: 'focus' } as const;

  it('selects and focuses, a hidden node directly', async () => {
    const { view, type, press } = await open({ search });
    act(() => view.graph.hide('oven'));
    await flush();
    await type('oven{ArrowDown}');
    await press('{Enter}');
    expect(view.graph.state().focus!.node.id).toBe('oven');
    expect(marked('is-selected')).toEqual(['Oven']);
    expect(marked('is-highlighted')).toEqual([]);
    expect(message()).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('tells why it cannot, and focuses after "Show it"', async () => {
    let all = false;
    const isVisible = (each: { id: string }) => all || each.id !== 'oven';
    const { view, type, press, click } = await open({
      search,
      isVisible,
      onReveal: () => {},
    });
    await type('oven');
    await press('{Enter}');
    expect(view.graph.state().focus).toBeNull();
    expect(reasons()).toEqual(['Filtered out']);
    await click(button('Show it'));
    all = true;
    await view.set({ search, isVisible: (e) => isVisible(e), onReveal() {} });
    expect(view.graph.state().focus!.node.id).toBe('oven');
    expect(message()).toBeNull();
    expect(document.activeElement).toBe(node('Oven'));
    fireEvent.keyDown(node('Oven'), { key: 'Escape' });
  });

  it('keeps a removed node away', async () => {
    const { view, type, press } = await open({ search });
    act(() => view.graph.remove('oven'));
    await flush();
    await type('oven');
    await press('{Enter}');
    expect(view.graph.state().focus).toBeNull();
    expect(message()!.textContent).toContain('is removed.');
    await type('s');
    expect(message()).toBeNull();
  });
});
