import { afterEach, expect, it } from 'vitest';
import { closeAll, open, settled } from '../helpers/page.js';

afterEach(closeAll);

it('two graphs in a page share nothing', async () => {
  const one = await open();
  const two = await open({ settings: { texts: { graphName: 'Second' } } });
  const page = two.element.innerHTML;

  one.graph.select('oven');
  one.graph.focus('mixer');
  one.graph.setLayout('radial');
  one.graph.zoomIn();
  one.element
    .querySelector('g.sfg-node')!
    .dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await settled();

  expect(two.element.innerHTML).toBe(page);
  expect(two.graph.state()).toMatchObject({
    selection: null,
    focus: null,
    layout: 'force',
  });
  expect(one.element.querySelector('.sfg-tooltip')).not.toBeNull();

  one.graph.destroy();
  expect(two.element.innerHTML).toBe(page);
  two.graph.select('oven');
  await settled();
  expect(two.element.querySelectorAll('.is-selected')).toHaveLength(1);
});
