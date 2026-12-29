import { act } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import type { ForceGraphProps } from '../../src/react/index.js';
import { camera, mouse, tooltip } from '../helpers/page.js';
import { flush, show, watchErrors } from '../helpers/react.js';

beforeEach(watchErrors);

it('keeps the fit clear of the cards at the bottom', async () => {
  const fitted = async (props: Partial<ForceGraphProps>) => {
    // So small a fit that the scale is the same whatever room there is.
    const view = await show({ ...props, settings: { zoom: { maxFit: 0.5 } } });
    act(() => view.graph.fit());
    await flush();
    const at = camera();
    view.unmount();
    return at;
  };
  const none = await fitted({ controls: false, search: false });
  const controls = await fitted({ search: false });
  const search = await fitted({ controls: false });

  // Half of the room taken beyond the margin of 24 px: 66 px and 88 px.
  expect(none.y - controls.y).toBeCloseTo(21);
  expect(none.y - search.y).toBeCloseTo(32);
});

it("puts the application's content into the tooltip of a link", async () => {
  await show({
    linkTooltip: (_, { source, target }) => (
      <em>{`${source.id} to ${target.id}`}</em>
    ),
  });
  act(
    () => void mouse('mouseover', document.querySelector('path.sfg-link-hit')!),
  );
  expect(tooltip()!.querySelector('em')!.textContent).toMatch(/^\w+ to \w+$/);
});
