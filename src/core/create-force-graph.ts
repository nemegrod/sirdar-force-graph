import { GraphFrame } from './shell/graph-frame.js';
import type { StageCommand } from './shell/graph-frame.js';
import { GraphStore } from './store.js';
import type { ForceGraphInstance, GraphOptions } from './types.js';
import type { ViewAction } from './view/types.js';

/**
 * Draws a graph in the element, which must have a size of its own, and returns
 * the means to read, command, update and end it.
 */
export function createForceGraph(
  element: HTMLElement,
  options: GraphOptions,
): ForceGraphInstance {
  let { onFail } = options;
  let ended = false;
  const destroy = () => {
    if (ended) return;
    ended = true;
    store.end();
    frame.destroy();
  };
  /** Once for a graph: it ends, and the application gets the error. */
  const fail = (error: unknown) => {
    if (ended) return;
    destroy();
    if (onFail === undefined) reportError(error);
    else onFail(error);
  };
  const store = new GraphStore(options, {
    draw: (input, create3D) => frame.draw(input, create3D),
    pin: (node) => frame.pin(node),
    fontSize: (): number => frame.fontSize(),
    fail,
  });
  const dispatch = (action: ViewAction) => store.dispatch(action);
  const frame = new GraphFrame(element, {
    dispatch,
    tooltip: (content) => store.tooltip(content),
    onNodeMenu: (node, at) => store.askMenu(node, at),
    onCloseMenu: () => store.close(),
    onZoomLimits: (limits) => store.setZoom(limits),
    drawn: () => store.setDrawn(),
    reserved: () => store.reserved(),
    onUsed3D: () => store.mode.markUsed(),
    onFailed3D: (kind, error) => store.mode.failed(kind, error),
    fail,
  });
  const command = (name: StageCommand) => () =>
    store.command(() => frame.command(name));
  store.begin();

  return {
    state: () => store.state(),
    node: (id) => store.node(id),
    settings: () => store.settings(),
    subscribe: (listener) => store.subscribe(listener),
    search: (text, limit) => store.search(text, limit),

    select: (id) =>
      dispatch(
        id === null
          ? { type: 'clearSelection' }
          : { type: 'selectNode', node: id },
      ),
    selectNodes: (nodes) => dispatch({ type: 'selectNodes', nodes }),
    highlight: (id) =>
      dispatch(
        id === null
          ? { type: 'clearHighlight' }
          : { type: 'highlightNode', node: id },
      ),
    centre: (node) => dispatch({ type: 'centreNode', node }),
    focus: (node) => dispatch({ type: 'focusNode', node }),
    showFullGraph: () => dispatch({ type: 'showFullGraph' }),
    expand: (node) => dispatch({ type: 'expandNode', node }),
    answerExpansion: (answer) => dispatch({ type: 'answerExpansion', answer }),
    collapse: (node) => dispatch({ type: 'collapseNode', node }),
    hide: (node) => dispatch({ type: 'hideNode', node }),
    remove: (node) => dispatch({ type: 'removeNode', node }),
    bringAllBack: () => dispatch({ type: 'bringAllBack' }),
    pin: (node) => store.pin(node),
    unpin: (node) => store.unpin(node),
    unpinAll: () => store.unpinAll(),
    show: (node, options) => store.show(node, options?.focus === true),

    zoomIn: command('zoomIn'),
    zoomOut: command('zoomOut'),
    fit: command('fit'),
    centreView: command('centreView'),

    setLayout: (layout) => dispatch({ type: 'setLayout', layout }),
    resetLayout: () => dispatch({ type: 'resetLayout' }),
    setLinkDistance: (value, final = true) =>
      dispatch({ type: 'setLinkDistance', value, final }),
    setRepulsion: (value, final = true) =>
      dispatch({ type: 'setRepulsion', value, final }),
    setTextSize: (value) => dispatch({ type: 'setTextSize', value }),
    setLimit: (value) => dispatch({ type: 'setLimit', value }),
    setNodeLabels: (on) => dispatch({ type: 'setNodeLabels', on }),
    setLinkLabels: (on) => dispatch({ type: 'setLinkLabels', on }),

    switchTo: (mode) => store.switchTo(mode),
    dismissNotice3D: () => store.mode.dismiss(),

    open: (part) => store.open(part),
    close: (kind) => store.close(kind),
    reserve: (strips) => store.reserve(strips),
    takeFocus: command('takeFocus'),

    update: (changes) => {
      if ('onFail' in changes) ({ onFail } = changes);
      store.update(changes);
    },
    destroy,
  };
}
