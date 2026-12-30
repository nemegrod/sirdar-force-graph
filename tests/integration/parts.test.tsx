/** `ForceGraph` with its parts, turned off and replaced. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForceGraph, useGraphState } from '../../src/react/index.js';
import { bakery } from '../helpers/graphs.js';
import { reportStageSize, LOADED } from '../helpers/setup.js';
import { camera, mouse, names, node, svg, tooltip } from '../helpers/page.js';
import {
  button,
  Boundary,
  flush,
  menu,
  rightClick,
  show,
  watchErrors,
} from '../helpers/react.js';

beforeEach(watchErrors);

const card = () => document.querySelector('.sfg-message-card');

describe('the messages and the placeholder', () => {
  it('waits with the placeholder and no message, then draws', async () => {
    const view = await show({
      status: 'waiting',
      placeholder: <p>Loading</p>,
    });
    expect(screen.getByText('Loading')).toBeTruthy();
    expect(card()).toBeNull();
    await view.set({ status: 'ready' });
    await act(() =>
      vi.waitFor(() => expect(view.graph.state().drawn).toBe(true), LOADED),
    );
    await flush();
    expect(screen.queryByText('Loading')).toBeNull();
  });

  it('keeps no placeholder when unavailable', async () => {
    await show({ status: 'unavailable', placeholder: <p>Loading</p> });
    expect(screen.queryByText('Loading')).toBeNull();
  });

  it('says that there are no nodes', async () => {
    await show({ nodes: [], links: [] });
    expect(card()!.getAttribute('role')).toBe('status');
    expect(card()!.textContent).toBe('There are no nodes.');
    expect(card()!.querySelector('button')).toBeNull();
  });

  it('offers to bring back what is hidden, and gives the graph focus', async () => {
    const view = await show();
    act(() => bakery().nodes.forEach(({ id }) => view.graph.hide(id)));
    await flush();
    expect(card()!.textContent).toBe(
      'Nothing to show for the current selection.Bring all back',
    );
    const all = card()!.querySelector('button')!;
    all.focus();
    fireEvent.click(all);
    await flush();
    expect(card()).toBeNull();
    expect(document.activeElement!.closest('svg')).toBe(svg());
  });

  it('offers nothing when only the filter hides', async () => {
    await show({ isVisible: () => false });
    expect(card()!.querySelector('button')).toBeNull();
  });

  it("sets the application's element bare, a text in the card", async () => {
    const view = await show({ message: <p role="alert">Our own</p> });
    const own = screen.getByRole('alert');
    expect(own.parentElement!.classList).toContain('sfg-centre-own');
    expect(own.closest('.sfg-card, [role="status"]')).toBeNull();

    for (const message of ['Words', 7]) {
      await view.set({ message });
      expect(card()!.textContent).toBe(String(message));
      expect(card()!.getAttribute('role')).toBe('status');
      expect(card()!.closest('.sfg-centre-own')).toBeNull();
    }
    for (const message of [null, false] as const) {
      await view.set({ message, isVisible: () => false });
      expect(card()).toBeNull();
      expect(document.querySelector('.sfg-centre')).toBeNull();
    }
  });

  it('puts the children before the graph, and a placeholder bare', async () => {
    await show({
      status: 'waiting',
      placeholder: <span>Wait</span>,
      children: <button type="button">Tool</button>,
    });
    const host = document.querySelector('.sfg-host')!;
    expect(
      button('Tool').compareDocumentPosition(host) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Wait').parentElement!.className).toBe(
      'sfg-centre sfg-centre-own',
    );
  });
});

describe('every part off', () => {
  it('is operated with state and commands alone', async () => {
    const view = await show({
      controls: false,
      statusRow: false,
      nodeMenu: false,
      message: null,
      search: false,
    });
    expect(document.querySelectorAll('button')).toHaveLength(0);
    expect(document.querySelector('.sfg-status')).toBeNull();
    await rightClick('Mixer');
    expect(menu()).toBeNull();

    act(() => view.graph.focus('mixer'));
    await flush();
    expect(view.graph.state().focus!.node.id).toBe('mixer');
    act(() => {
      view.graph.showFullGraph();
      view.graph.hide('oven');
    });
    await flush();
    expect(names()).not.toContain('Oven');
    act(() => view.graph.bringAllBack());
    await flush();
    expect(names()).toContain('Oven');
  });

  it('lets the application build its own part', async () => {
    function Count() {
      const view = useGraphState(null);
      return <span>{view === null ? 'none' : 'some'}</span>;
    }
    await show({ children: <Count /> });
    expect(screen.getByText('none').parentElement!.className).toBe(
      'sfg-content',
    );
  });
});

describe('the component', () => {
  it('makes one graph in strict mode and leaves nothing behind', async () => {
    const view = render(
      <StrictMode>
        <ForceGraph {...bakery()} className="own" />
      </StrictMode>,
    );
    await flush();
    expect(view.container.querySelectorAll('.sfg-graph')).toHaveLength(1);
    expect(view.container.firstElementChild!.className).toBe('sfg own');
    view.unmount();
    expect(document.querySelector('.sfg-graph')).toBeNull();
  });

  it.each([
    [
      'at the start',
      {
        isVisible: () => {
          throw new Error('boom');
        },
      },
    ],
    [
      'on a change',
      {
        onSelect: () => {
          throw new Error('boom');
        },
      },
    ],
  ])('hands a failure %s to the error boundary', async (_, props) => {
    // React reports what a boundary catches; that is what is asked for here.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const caught = vi.fn();
    let graph: { select: (id: string) => void } | null = null;
    render(
      <Boundary onError={caught}>
        <ForceGraph
          {...bakery()}
          {...props}
          ref={(handle) => {
            graph ??= handle;
          }}
        />
      </Boundary>,
    );
    await flush();
    act(() => graph?.select('mixer'));
    await flush();
    expect(screen.getByText('failed')).toBeTruthy();
    expect(caught).toHaveBeenCalledWith(new Error('boom'));
  });

  it("puts the application's content into the graph's tooltip", async () => {
    await show({
      nodeTooltip: ({ id }, { links }) =>
        id === 'spare' ? null : <b>{`${id} ${links}`}</b>,
    });
    act(() => void mouse('mouseover', node('Oven')));
    expect(tooltip()!.querySelector('b')!.textContent).toBe('oven 3');
    act(() => void mouse('mouseover', node('Spare part')));
    expect(tooltip()).toBeNull();
  });

  it('moves the parts by the insets', async () => {
    const view = await show({ settings: { insets: { bottom: 88 } } });
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--sfgi-inset-bottom')).toBe('88px');
    await view.set({ settings: {} });
    expect(root.style.getPropertyValue('--sfgi-inset-bottom')).toBe('0px');
  });

  it('keeps the fit of a focus clear of the status row and the card', async () => {
    // As in a browser: React renders when it is told, not when `act` ends.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(560);
    const reservedFor = async (statusRow: boolean) => {
      const view = await show({ statusRow });
      view.graph.focus('mixer');
      await new Promise((done) => setTimeout(done, 50));
      const at = camera();
      view.unmount();
      return at;
    };
    const clear = await reservedFor(true);
    const without = await reservedFor(false);
    expect(clear.k).toBeLessThan(without.k);
    vi.unstubAllGlobals();
  });
});

describe('what the review found', () => {
  it('shows the layout menu however it is opened', async () => {
    const view = await show();
    act(() => view.graph.open({ kind: 'layout' }));
    await flush();
    expect(menu()!.getAttribute('aria-label')).toBe('Layout');
    act(() => view.graph.close());
    await flush();
    expect(menu()).toBeNull();
  });

  it('draws no card for a 3D button that there is none of', async () => {
    await show({ controls: ['3d'] });
    expect(document.querySelector('.sfg-view-card')).toBeNull();
  });

  it('shows a focus text without the name as it is', async () => {
    const view = await show({
      settings: { texts: { focusedOn: () => 'Fixed' } },
    });
    act(() => view.graph.focus('mixer'));
    await flush();
    const text = document.querySelector('.sfg-status-messages p')!;
    expect(text.textContent).toBe('Fixed');
    expect(text.querySelector('button')).not.toBeNull();
  });

  it('tells the sheet the height of the element', async () => {
    const view = await show();
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--sfgi-height')).toBe('700px');
    act(() => reportStageSize({ width: 400, height: 300 }));
    expect(root.style.getPropertyValue('--sfgi-height')).toBe('300px');
  });
});

describe('the graph in the document', () => {
  const graphs = () => document.querySelectorAll('svg.sfg-svg');
  /** What Tab can stop at within the graph itself. */
  const stops = () =>
    document.querySelectorAll('.sfg-host [tabindex], .sfg-host svg');

  it.each(['waiting', 'unavailable'] as const)(
    'is not there while %s, whatever is asked of it',
    async (status) => {
      const load3D = vi.fn(() => new Promise<never>(() => {}));
      const view = await show({ status, load3D });
      act(() => {
        view.graph.takeFocus();
        view.graph.fit();
        view.graph.focus('mixer');
        view.graph.showFullGraph();
        view.graph.switchTo('3d');
      });
      await view.set({
        status,
        load3D,
        settings: { texts: { graphName: 'Early' } },
      });
      expect(graphs()).toHaveLength(0);
      expect(stops()).toHaveLength(0);
      expect(screen.queryByRole('application')).toBeNull();
      expect(document.activeElement).toBe(document.body);
      expect(load3D).not.toHaveBeenCalled();
      expect(view.graph.state()).toMatchObject({ drawn: false, mode: '2d' });

      // Named and described from the moment it is there.
      const added: (string | null)[] = [];
      const { prepend } = Element.prototype;
      vi.spyOn(Element.prototype, 'prepend').mockImplementation(function (
        this: Element,
        ...nodes
      ) {
        for (const each of nodes) {
          if (each instanceof SVGSVGElement) {
            const id = each.getAttribute('aria-describedby')!;
            added.push(each.getAttribute('aria-label'));
            added.push(document.getElementById(id)!.textContent);
          }
        }
        prepend.apply(this, nodes);
      });
      await view.set({
        status: 'ready',
        load3D,
        settings: { texts: { graphName: 'Late' } },
      });
      await act(() =>
        vi.waitFor(() => expect(view.graph.state().drawn).toBe(true), LOADED),
      );
      await flush();
      expect(added).toEqual(['Late', expect.stringContaining('Arrow keys')]);
      expect(graphs()).toHaveLength(1);
      expect(graphs()[0]!.parentElement!.firstElementChild).toBe(graphs()[0]);

      // It answers to the pointer and takes focus, as one that was ready.
      fireEvent.click(node('Mixer'), { detail: 1 });
      await flush();
      expect(view.graph.state().selection!.id).toBe('mixer');
      act(() => view.graph.takeFocus());
      expect(document.activeElement).toBe(node('Mixer'));
    },
  );

  it('stays once it is there, without nodes as well', async () => {
    const view = await show();
    const [svg] = graphs();
    await view.set({ status: 'unavailable' });
    expect(graphs()[0]).toBe(svg);
    await view.set({ status: 'ready', nodes: [], links: [] });
    expect(graphs()[0]).toBe(svg);
    expect(svg!.getAttribute('aria-label')).toBe('Graph');
  });

  it('is never made when the component goes before the data', async () => {
    const view = await show({ status: 'waiting' });
    view.unmount();
    await flush();
    expect(graphs()).toHaveLength(0);
    expect(document.querySelector('.sfg-graph')).toBeNull();
  });
});
