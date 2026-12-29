import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphOptions } from '../../src/core/index.js';
import { StageController } from '../../src/core/stage/stage-controller.js';
import {
  closeAll,
  make,
  mouse,
  node,
  open,
  press,
  settle,
} from '../helpers/page.js';

afterEach(() => {
  closeAll();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const error = new Error('of the application');
const fail = (): never => {
  throw error;
};

describe('a function of the application that throws', () => {
  it.each<[string, Partial<GraphOptions>, () => unknown]>([
    ['nodeTooltip', { nodeTooltip: fail }, hoverNode],
    ['linkTooltip', { linkTooltip: fail }, hoverLink],
    ['onSelect', { onSelect: fail }, () => press(node('Oven'))],
    ['onNodeMenu', { onNodeMenu: fail }, askMenu],
  ])('ends the graph once: %s', async (_, options, act) => {
    const onFail = vi.fn();
    const { element, graph } = await open({ onFail, ...options });
    const stage = element.querySelector('svg')!;
    await act();
    await settle();
    expect(onFail.mock.calls).toEqual([[error]]);
    expect(element.childElementCount).toBe(0);
    // Nothing that follows reaches the application.
    stage.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    graph.select('oven');
    graph.update({ isVisible: fail });
    graph.fit();
    await settle();
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('also when it is a filter, a callback or a listener given later', async () => {
    for (const act of [
      (graph: ReturnType<typeof make>['graph']) =>
        graph.update({ isVisible: fail }),
      (graph: ReturnType<typeof make>['graph']) => {
        graph.update({ onChange: fail });
        graph.select('oven');
      },
      (graph: ReturnType<typeof make>['graph']) => {
        graph.subscribe(fail);
        graph.select('oven');
      },
    ]) {
      const onFail = vi.fn();
      const { element, graph } = await open({ onFail });
      act(graph);
      await settle();
      expect(onFail.mock.calls).toEqual([[error]]);
      expect(element.childElementCount).toBe(0);
      closeAll();
    }
  });

  it('at the very start, and without onFail to the page', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const { element, graph } = make({ isVisible: fail });
    await settle();
    expect(report.mock.calls).toEqual([[error]]);
    expect(element.childElementCount).toBe(0);
    graph.destroy();
  });
});

it('a drawing that fails ends the graph and reaches onFail once', async () => {
  const onFail = vi.fn();
  const { element, graph } = await open({ onFail });
  vi.spyOn(StageController.prototype, 'update').mockImplementation(fail);
  graph.select('oven');
  await settle();
  graph.select('mixer');
  await settle();
  expect(onFail.mock.calls).toEqual([[error]]);
  expect(element.childElementCount).toBe(0);
});

function hoverNode(): void {
  mouse('mouseover', node('Oven'));
}

function hoverLink(): void {
  mouse('mouseover', document.querySelector('path.sfg-link-hit')!);
}

function askMenu(): void {
  mouse('contextmenu', node('Oven'), 100, 100, { button: 2 });
}
