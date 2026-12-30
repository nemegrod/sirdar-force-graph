/** Renders `ForceGraph` with the bakery and acts on it as a user does. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { Component, createRef } from 'react';
import type { ReactNode } from 'react';
import { afterEach, expect, vi } from 'vitest';
import { ForceGraph } from '../../src/react/index.js';
import type { ForceGraphProps } from '../../src/react/index.js';
import { bakery } from './graphs.js';
import { node, settle } from './page.js';
import { LOADED } from './setup.js';

/** What an application's error boundary would do. */
export class Boundary extends Component<
  { children: ReactNode; onError?: (error: unknown) => void },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }
  override render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

const consoleError = vi.fn<typeof console.error>();

/** Fails a test on anything that React or the page writes as an error. */
export function watchErrors(): void {
  consoleError.mockReset();
  vi.spyOn(console, 'error').mockImplementation(consoleError);
}

afterEach(() => {
  cleanup();
  expect(consoleError).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

/** Waits until changes are told, drawn and rendered. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) await act(settle);
}

export async function show(props: Partial<ForceGraphProps> = {}) {
  const ref = createRef<NonNullable<unknown>>() as NonNullable<
    ForceGraphProps['ref']
  > & { current: Parameters<typeof graphOf>[0] };
  const element = (more: Partial<ForceGraphProps>) => (
    <ForceGraph {...bakery()} {...more} ref={ref} />
  );
  const view = render(element(props));
  const waiting = props.status !== undefined && props.status !== 'ready';
  if (!waiting && props.nodes?.length !== 0) {
    await act(() =>
      vi.waitFor(
        () => expect(graphOf(ref.current).state().drawn).toBe(true),
        LOADED,
      ),
    );
  }
  await flush();
  return {
    ...view,
    get graph() {
      return graphOf(ref.current);
    },
    async set(more: Partial<ForceGraphProps>) {
      view.rerender(element({ ...props, ...more }));
      await flush();
    },
  };
}

type Ref = NonNullable<ForceGraphProps['ref']>;
type HandleOf<T> = T extends { current: infer H } ? H : never;
function graphOf(handle: HandleOf<Ref> | null) {
  if (handle === null) throw new Error('no graph');
  return handle;
}

export const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>('button', { name });
export const rows = () => [
  ...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]'),
];
export const rowName = (row: Element) =>
  row.querySelector('.sfg-menu-label')!.textContent!;
export const row = (name: string) =>
  rows().find((each) => rowName(each) === name)!;
export const menu = () => screen.queryByRole('menu');

export async function rightClick(name: string) {
  act(() => {
    node(name).dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 100,
      }),
    );
  });
  await flush();
}
