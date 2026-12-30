/** Links with a mark at their middle in the 2D graph. */
import { afterEach, expect, it, vi } from 'vitest';
import { svgShape } from '../../src/core/index.js';
import type { GraphLink, GraphOptions } from '../../src/core/index.js';
import {
  at,
  closeAll,
  drag,
  mouse,
  node,
  numbers,
  open,
  places,
  settle,
  settled,
  tooltipLines,
  zoomTo,
} from '../helpers/page.js';

afterEach(closeAll);

const box = (tick = '') =>
  svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
    <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${tick}
  </svg>`);
const empty = box();
const ticked = box(
  '<path d="M5 8L7 10.5L11 5.5" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>',
);

const nodes = ['a', 'b', 'c'].map((id) => ({ id }));
const show = (links: GraphLink[], more: Partial<GraphOptions> = {}) =>
  open({ nodes, links, ...more });
const marks = () => [
  ...document.querySelectorAll<SVGGElement>('.sfg-links > .sfg-link-mark'),
];
const text = (mark: Element) => mark.querySelector('text');
const place = (element: Element) =>
  numbers(element.getAttribute('transform')!) as [number, number];
const label = () => document.querySelector('.sfg-link-label')!;

it('stand at the middle with their text, whatever the switch says', async () => {
  await show([
    {
      ...{ source: 'a', target: 'b', color: 'teal' },
      mark: { shape: empty, text: 'A text that is far too long to be shown' },
    },
    { source: 'b', target: 'c', mark: { shape: ticked } },
  ]);
  expect(document.querySelector('.sfg-link-label')).toBeNull();
  const [first, second] = marks();
  const [ax, ay] = at('a');
  const [bx, by] = at('b');
  expect(first!.getAttribute('transform')).not.toContain('rotate');
  expect(place(first!)).toEqual([
    ...[expect.closeTo((ax + bx) / 2), expect.closeTo((ay + by) / 2)],
  ]);

  // The box is 10 px wide, on a plate that reaches 2 px further.
  const plates = [...first!.querySelectorAll<SVGElement>('.sfg-mark-plate')];
  const [scale] = numbers(plates[0]!.getAttribute('transform')!);
  const xs = numbers(plates[0]!.getAttribute('d')!).filter((_, i) => !(i % 2));
  expect(Math.max(...xs) * scale!).toBeCloseTo(5, 1);
  const widths = plates.map(
    ({ style }) => parseFloat(style.strokeWidth) * scale!,
  );
  expect(widths).toEqual([expect.closeTo(4), expect.closeTo(5.5)]);

  const line = (mark: Element) =>
    [...mark.querySelectorAll<SVGElement>('.sfg-node-form')].map(
      ({ style }) => style.stroke,
    );
  expect(line(first!).join()).toContain('teal');
  // The colour of the style sheet, once for each form.
  expect(line(second!)).toEqual(['var(--sfgi-link)', 'var(--sfgi-link)']);
  expect(text(first!)!.textContent).toBe('A text that is far too l…');
  expect(Number(text(first!)!.getAttribute('x'))).toBeCloseTo(9, 1);
  expect(text(second!)).toBeNull();
});

it('leave the text alone without a shape, and nothing without both', async () => {
  const evil = { drawing: { forms: [] } } as unknown as typeof empty;
  await show([
    { source: 'a', target: 'b', mark: { shape: evil, text: '<b>x</b>' } },
    { source: 'b', target: 'c', mark: { shape: evil } },
    { source: 'a', target: 'c', mark: {} },
  ]);
  const [mark, ...others] = marks();
  expect(others).toEqual([]);
  expect([...mark!.children].map((each) => each.tagName)).toEqual(['text']);
  expect(text(mark!)!.textContent).toBe('<b>x</b>');
  expect(text(mark!)!.classList.contains('is-alone')).toBe(true);
  expect(text(mark!)!.getAttribute('x')).toBe('0');
});

it('follow curves and loops, and nodes that are moved', async () => {
  const mark = { shape: empty };
  const { graph } = await show([
    { source: 'a', target: 'b', mark },
    { source: 'b', target: 'a', mark },
    { source: 'c', target: 'c', mark },
  ]);
  const spots = () => {
    const [ax, ay] = at('a');
    const [bx, by] = at('b');
    const away = marks()
      .slice(0, 2)
      .map((each) => {
        const [x, y] = place(each);
        return Math.hypot(x - (ax + bx) / 2, y - (ay + by) / 2);
      });
    const [cx, cy] = at('c');
    const [lx, ly] = place(marks()[2]!);
    return [...away, lx - cx, ly - cy];
  };
  // Halfway to the control points, and 28 px over the node.
  const expected = [12, 12, 0, -36].map((each) => expect.closeTo(each, 3));
  expect(spots()).toEqual(expected);
  await drag('b', 90, -70);
  await drag('c', -40, 30);
  await settled();
  expect(spots()).toEqual(expected);
  graph.setLayout('layered');
  await settled();
  expect(spots()).toEqual(expected);

  // One over the other: a middle there still is.
  const [ax, ay] = at('a');
  const [bx, by] = at('b');
  await drag('a', bx - ax, by - ay);
  for (const each of marks()) {
    expect(each.getAttribute('transform')).not.toMatch(/NaN|Infinity/);
  }
});

it('have the name of the link level under them, and none else has', async () => {
  const link = { source: 'a', target: 'b', label: 'name' };
  const { graph } = await show([{ ...link, mark: { shape: empty } }], {
    settings: { labels: { links: true } },
  });
  const below = () => {
    expect(label().getAttribute('transform')).not.toContain('rotate');
    const [[x, y], [lx, ly]] = [place(marks()[0]!), place(label())];
    expect(lx).toBeCloseTo(x);
    return ly - y;
  };
  // Half the box, 2 px and half the size of the font.
  expect(below()).toBeCloseTo(5 + 2 + 6, 1);
  const before = places();
  graph.update({ links: [{ ...link, mark: { text: 'text' } }] });
  await settled();
  expect(below()).toBeCloseTo(6 + 2 + 6);
  graph.update({ links: [link] });
  await settled();
  expect(marks()).toEqual([]);
  expect(label().getAttribute('transform')).toContain('rotate');
  graph.update({ links: [{ ...link, mark: { shape: ticked } }] });
  await settled();
  expect(marks()).toHaveLength(1);
  expect(places()).toEqual(before);
  // Over the lines and names, also after the names were made anew.
  graph.setLinkLabels(false);
  graph.setLinkLabels(true);
  await settle();
  expect(marks()[0]!.nextElementSibling).toBeNull();
});

it('are pointed at as their link, and follow the zoom as names do', async () => {
  const linkTooltip = vi.fn(() => null);
  const links = [
    { source: 'a', target: 'b', mark: { shape: empty, text: 'one' } },
    { source: 'b', target: 'a', mark: { shape: empty, text: 'two' } },
  ];
  const { graph } = await show(links);
  mouse('mouseover', text(marks()[0]!)!);
  const first = tooltipLines();
  expect(first.join()).toContain('a');
  mouse('mouseover', document.querySelector('path.sfg-link-hit')!);
  expect(tooltipLines()).toEqual(first);
  graph.update({ linkTooltip });
  await settle();
  mouse('mouseover', marks()[1]!.querySelector('path')!);
  expect(linkTooltip).toHaveBeenLastCalledWith(links[1], expect.anything());

  const clicked = async (target: Element) => {
    graph.select('c');
    await settle();
    mouse('click', target);
    await settle();
    return graph.state().selection;
  };
  const byMark = await clicked(marks()[1]!.querySelector('path')!);
  const byLink = await clicked(document.querySelector('path.sfg-link-hit')!);
  expect(byMark).toEqual(byLink);

  graph.select(null);
  await settle();
  zoomTo(0.5);
  const near = () =>
    marks().filter((each) => each.classList.contains('is-near')).length;
  expect(near()).toBe(0);
  mouse('mouseover', node('a'));
  expect(near()).toBe(2);
});
