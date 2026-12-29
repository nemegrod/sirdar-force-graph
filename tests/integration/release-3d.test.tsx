/** Leaving the page lets go of the 3D graph, also of one still on its way. */
import { act, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import type { Load3D } from '../../src/core/index.js';
import {
  deferred,
  fakeGraph3D,
  frame,
  offerWebGL2,
  recordedGraph3D,
} from '../helpers/fake-stage-3d.js';
import { flush, show, watchErrors } from '../helpers/react.js';
import { viewButton } from '../helpers/view-card.js';
import { LOADED } from '../helpers/setup.js';

beforeEach(() => {
  watchErrors();
  offerWebGL2();
});

it('makes no 3D graph when the load ends after the unmount', async () => {
  const { load3D, stages, module } = fakeGraph3D();
  const load = deferred<Awaited<ReturnType<Load3D>>>();
  load3D.mockReturnValue(load.promise);
  const view = await show({ load3D });
  fireEvent.click(viewButton('3D view'));
  await flush();
  expect(view.graph.state().mode).toBe('loading');

  view.unmount();
  await act(async () => load.resolve(module));
  await frame();

  expect(stages).toHaveLength(0);
  expect(document.querySelector('.sfg-3d')).toBeNull();
});

it('releases the drawing when the component leaves in 3D', async () => {
  const { load3D, pictures } = recordedGraph3D();
  const view = await show({ load3D });
  fireEvent.click(viewButton('3D view'));
  await waitFor(() => expect(pictures).toHaveLength(1), LOADED);
  await frame();

  view.unmount();

  expect(pictures[0]!.disposed).toBe(true);
  expect(document.querySelector('.sfg-3d')).toBeNull();
});
