/** A session makes no request and leaves no trace. */
import { fireEvent } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeImages } from '../helpers/fake-image.js';
import { offerWebGL2, recordedGraph3D } from '../helpers/fake-stage-3d.js';
import {
  button,
  flush,
  rightClick,
  row,
  show,
  watchErrors,
} from '../helpers/react.js';
import { viewButton } from '../helpers/view-card.js';

beforeEach(watchErrors);

it('makes no request, sets no cookie and stores nothing', async () => {
  const fetchFn = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchFn);
  const images = fakeImages();
  const xhr = vi.spyOn(XMLHttpRequest.prototype, 'open');
  const cookie = vi.spyOn(Document.prototype, 'cookie', 'set');
  const stored = vi.spyOn(Storage.prototype, 'setItem');

  offerWebGL2();
  const load3D = vi.fn(recordedGraph3D().load3D);
  await show({ load3D });
  await rightClick('Mixer');
  fireEvent.click(row('Focus'));
  await flush();
  fireEvent.click(button('Show full graph'));
  fireEvent.click(viewButton('Settings'));
  await flush();
  // The code of 3D is asked for when the user does, and not before.
  expect(load3D).not.toHaveBeenCalled();
  fireEvent.click(viewButton('3D view'));
  await flush();
  expect(load3D).toHaveBeenCalledOnce();
  expect(document.querySelector('.sfg-3d canvas')).not.toBeNull();

  expect(fetchFn).not.toHaveBeenCalled();
  expect(images.asked()).toEqual([]);
  expect(document.querySelector('image, img')).toBeNull();
  expect(xhr).not.toHaveBeenCalled();
  expect(cookie).not.toHaveBeenCalled();
  expect(stored).not.toHaveBeenCalled();
  expect(document.cookie).toBe('');
  expect(localStorage).toHaveLength(0);
  expect(sessionStorage).toHaveLength(0);
  vi.unstubAllGlobals();
});
