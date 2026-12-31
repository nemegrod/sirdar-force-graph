/** What the user can do with a node, besides selecting and moving it. */
export type NodeAction = 'focus' | 'expand' | 'collapse' | 'hide' | 'remove';

type OfName = (name: string) => string;
type OfCount = (count: number) => string;

/**
 * Every text that the package displays or speaks. A text that holds a name or a
 * number is a function that gets the value.
 */
export interface GraphTexts {
  // The graph
  /** The name of the graph for assistive technology. */
  readonly graphName: string;
  /** The name of the 3D graph; when omitted `graphName` and ", 3D". */
  readonly graphName3D: string;
  /**
   * Describes the keys of the 2D graph, for the actions the user has. `hasMenu`
   * tells whether the menu keys open a menu.
   */
  readonly keys: (actions: readonly NodeAction[], hasMenu: boolean) => string;
  /** The same for the 3D graph. */
  readonly keys3D: (actions: readonly NodeAction[], hasMenu: boolean) => string;
  /** Spoken after the name of a pinned node. */
  readonly pinnedSpoken: string;
  readonly pickedUp: OfName;
  readonly dropped: OfName;
  readonly moveCancelled: string;
  readonly shown3D: string;
  readonly shown2D: string;
  readonly noSelection: string;
  readonly notInView: OfName;
  readonly linkCount: OfCount;
  readonly pinned: string;
  readonly linkEnds: (source: string, target: string) => string;

  // Actions and the node menu
  readonly menuName: OfName;
  readonly removeKey: string;
  readonly focus: string;
  readonly focusLine: string;
  readonly expand: string;
  readonly expandLine: string;
  readonly collapse: string;
  readonly collapseLine: string;
  readonly hide: string;
  readonly hideLine: string;
  readonly remove: string;
  readonly removeLine: string;
  readonly noNeighbours: string;
  readonly allNeighboursShown: string;
  readonly noNeighbourToCollapse: string;

  // Status row and messages
  readonly statusName: string;
  readonly focusedOn: OfName;
  readonly showFullGraph: string;
  readonly rootRemoved: string;
  readonly rootHidden: string;
  readonly rootFiltered: string;
  readonly rootAlone: string;
  readonly membersFiltered: OfCount;
  readonly hiddenCount: OfCount;
  readonly removedCount: OfCount;
  readonly bringAllBack: string;
  readonly allShownNotice: string;
  readonly neighboursAwayNotice: OfCount;
  readonly nothingToCollapseNotice: string;
  /** Gets `selection.max`. */
  readonly selectionFullNotice: OfCount;
  readonly noNodes: string;
  readonly nothingShown: string;

  // Why a node is not shown
  readonly reasonRemoved: string;
  readonly reasonNotInFocus: string;
  readonly reasonFiltered: string;
  readonly reasonHidden: string;

  // Search
  readonly searchName: string;
  readonly searchNodes: string;
  readonly clearSearch: string;
  readonly searchResults: string;
  readonly noMatches: string;
  readonly moreResults: OfCount;
  readonly shownCounts: (
    nodes: number,
    allNodes: number,
    links: number,
    allLinks: number,
  ) => string;
  readonly isRemoved: OfName;
  readonly isNotShown: OfName;
  readonly showIt: string;

  // Control card, settings and layouts
  readonly controlsName: string;
  readonly viewControls: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly atMaxZoom: string;
  readonly atMinZoom: string;
  readonly fit: string;
  readonly centreView: string;
  readonly noneShown: string;
  readonly unpinAll: string;
  readonly nonePinned: string;
  readonly view3D: string;
  readonly loading3DNote: string;
  readonly settings: string;
  readonly layoutButton: OfName;
  readonly only2D: string;
  readonly nodeLabels: string;
  readonly linkLabels: string;
  readonly textSize: string;
  readonly linkDistance: string;
  readonly repulsion: string;
  readonly layout: string;
  readonly layoutForce: string;
  readonly layoutForceLine: string;
  readonly layoutLayered: string;
  readonly layoutLayeredLine: string;
  readonly layoutRadial: string;
  readonly layoutRadialLine: string;
  readonly layoutGrouped: string;
  readonly layoutGroupedLine: string;
  readonly resetLayout: string;
  readonly resetLayoutLine: string;
  /** A slider's value as a factor of its normal one. */
  readonly factor: (value: number) => string;

  // The node limit
  /** The reason of a node that the limit leaves out. */
  readonly reasonLimit: string;
  /** How many are shown, of how many there would be without the limit. */
  readonly limitCount: (shown: number, all: number) => string;
  readonly nodeLimit: string;
  /** Asks whether to expand the node. */
  readonly limitQuestion: OfName;
  /** How many nodes an expansion adds, and the limit. */
  readonly limitAdds: (count: number, limit: number) => string;
  readonly limitRoomFor: OfCount;
  readonly limitMakeRoom: string;
  readonly limitMakeRoomLine: OfCount;
  readonly limitNoRoom: string;
  readonly limitFocus: string;
  readonly limitCancel: string;

  // The notice of the 3D graph and its gestures
  readonly loading3D: string;
  readonly noWebGL: string;
  readonly notLoaded: string;
  readonly lost: string;
  readonly dismiss: string;
  /** One line each. */
  readonly gestures: readonly string[];
}

/** The parts of a description, less those of actions the user does not have. */
const keysOf = (
  actions: readonly NodeAction[],
  parts: readonly (string | readonly [NodeAction, string])[],
): string =>
  parts
    .flatMap((part) => {
      if (typeof part === 'string') return [part];
      const [action, text] = part;
      return actions.includes(action) ? [text] : [];
    })
    .join(', ');

const menuKeys = (hasMenu: boolean): readonly string[] =>
  hasMenu ? ['the menu key or Shift+F10 opens its menu'] : [];
const ESCAPE_KEY =
  'Escape clears the highlight, else shows the full graph, else clears the ' +
  'selection.';

const nodesOf: OfCount = (count) => (count === 1 ? '1 node' : `${count} nodes`);

/** The English texts, each in use where the application gives none. */
export const DEFAULT_TEXTS: GraphTexts = {
  graphName: 'Graph',
  graphName3D: 'Graph, 3D',
  keys: (actions, hasMenu) =>
    keysOf(actions, [
      'Arrow keys move to the nearest node in that direction',
      'Enter selects it',
      ...menuKeys(hasMenu),
      ['focus', 'F focuses on it'],
      ['expand', 'E adds its neighbours to the view'],
      ['collapse', 'C hides the neighbours that link to nothing else'],
      ['hide', 'H hides it'],
      ['remove', 'Delete or Backspace removes it'],
      'M picks up the node',
      'then the arrow keys move it',
      'Enter drops and pins it and Escape puts it back',
      'R unpins it',
      'Shift with an arrow key pans',
      'plus and minus zoom',
      '0 fits the graph',
      ESCAPE_KEY,
    ]),
  keys3D: (actions, hasMenu) =>
    'A picture of the view in three dimensions. Its nodes are not read out ' +
    'one by one; the 2D graph gives the same view node by node. ' +
    'Arrow keys turn the graph, Shift with an arrow key pans, ' +
    'plus and minus zoom, 0 fits. ' +
    `${keysOf(actions, [
      'For the selected node',
      'chosen through search or with a click',
      ...menuKeys(hasMenu),
      ['focus', 'F focuses on it'],
      ['expand', 'E adds its neighbours'],
      ['collapse', 'C hides the neighbours that link to nothing else'],
      ['hide', 'H hides it'],
      ['remove', 'Delete or Backspace removes it'],
      'M picks it up',
      'then the arrow keys move it',
      'Enter drops and pins it and Escape puts it back',
      'R unpins it',
    ])}. ${ESCAPE_KEY}`,
  pinnedSpoken: 'pinned',
  pickedUp: (name) => `Picked up ${name}`,
  dropped: (name) => `Dropped ${name}, pinned`,
  moveCancelled: 'Move cancelled',
  shown3D: '3D graph shown',
  shown2D: '2D graph shown',
  noSelection: 'No node is selected. Search for one first.',
  notInView: (name) => `${name} is not shown.`,
  linkCount: (count) => {
    if (count === 0) return 'No links';
    return count === 1 ? '1 link' : `${count} links`;
  },
  pinned: 'Pinned',
  linkEnds: (source, target) => `${source} → ${target}`,

  menuName: (name) => `Actions for ${name}`,
  removeKey: 'Del',
  focus: 'Focus',
  focusLine: 'Show only this node and its neighbours.',
  expand: 'Expand',
  expandLine: 'Show all its neighbours.',
  collapse: 'Collapse',
  collapseLine: 'Hide neighbours that link to nothing else.',
  hide: 'Hide',
  hideLine: 'Until a neighbour is expanded.',
  remove: 'Remove',
  removeLine: 'Until all are brought back.',
  noNeighbours: 'No neighbours.',
  allNeighboursShown: 'All neighbours are shown.',
  noNeighbourToCollapse: 'No neighbour to collapse.',

  statusName: 'Status',
  focusedOn: (name) => `Focused on ${name}`,
  showFullGraph: 'Show full graph',
  rootRemoved: '(removed)',
  rootHidden: '(hidden)',
  rootFiltered: '(filtered out)',
  rootAlone: 'no neighbours',
  membersFiltered: (count) => `${count} filtered out`,
  hiddenCount: (count) => `${count} hidden`,
  removedCount: (count) => `${count} removed`,
  bringAllBack: 'Bring all back',
  allShownNotice: 'All neighbours are shown',
  neighboursAwayNotice: (count) =>
    count === 1
      ? '1 neighbour is not shown: filtered out or removed'
      : `${count} neighbours are not shown: filtered out or removed`,
  nothingToCollapseNotice: 'No neighbour to collapse',
  selectionFullNotice: (max) =>
    max === 1
      ? 'At most 1 node can be selected'
      : `At most ${max} nodes can be selected`,
  noNodes: 'There are no nodes.',
  nothingShown: 'Nothing to show for the current selection.',

  reasonRemoved: 'Removed',
  reasonNotInFocus: 'Not in focus',
  reasonFiltered: 'Filtered out',
  reasonHidden: 'Hidden',

  searchName: 'Search',
  searchNodes: 'Search nodes',
  clearSearch: 'Clear search',
  searchResults: 'Search results',
  noMatches: 'No nodes match.',
  moreResults: (count) => `${count} more. Type more to narrow.`,
  shownCounts: (nodes, allNodes, links, allLinks) =>
    `${nodes} of ${allNodes} nodes · ${links} of ${allLinks} links`,
  isRemoved: (name) => `${name} is removed. "Bring all back" brings it back.`,
  isNotShown: (name) => `${name} is not shown:`,
  showIt: 'Show it',

  controlsName: 'Settings and view',
  viewControls: 'View controls',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  atMaxZoom: 'At the largest zoom',
  atMinZoom: 'At the smallest zoom',
  fit: 'Fit',
  centreView: 'Centre view',
  noneShown: 'No node is shown',
  unpinAll: 'Unpin all',
  nonePinned: 'No node is pinned',
  view3D: '3D view',
  loading3DNote: 'Loading 3D. Press again to stay in 2D.',
  settings: 'Settings',
  layoutButton: (name) => `Layout: ${name}`,
  only2D: 'For the 2D graph only: 3D has the force layout',
  nodeLabels: 'Node labels',
  linkLabels: 'Link labels',
  textSize: 'Text size',
  linkDistance: 'Link distance',
  repulsion: 'Repulsion',
  layout: 'Layout',
  layoutForce: 'Force',
  layoutForceLine: 'Nodes settle freely around their links.',
  layoutLayered: 'Layered',
  layoutLayeredLine: 'Rows from the top, one per step from the root nodes.',
  layoutRadial: 'Radial',
  layoutRadialLine:
    'Rings around the centre, one per step from the root nodes.',
  layoutGrouped: 'Grouped',
  layoutGroupedLine: 'One cluster for each group.',
  resetLayout: 'Reset layout',
  resetLayoutLine: 'Arrange again and release all pins.',
  factor: (value) => `${Number(value.toFixed(2))}×`,

  reasonLimit: 'Over the limit',
  limitCount: (shown, all) => `Limit: ${shown} of ${nodesOf(all)}`,
  nodeLimit: 'Node limit',
  limitQuestion: (name) => `Expand ${name}?`,
  limitAdds: (count, limit) =>
    `This adds ${nodesOf(count)}, past the limit of ${limit}.`,
  limitRoomFor: (count) =>
    `Only ${count} of them ${count === 1 ? 'finds' : 'find'} room.`,
  limitMakeRoom: 'Make room',
  limitMakeRoomLine: (count) => `Hides ${nodesOf(count)} with a single link.`,
  limitNoRoom: 'No node can make way.',
  limitFocus: 'Focus on the node instead',
  limitCancel: 'Cancel',

  loading3D: 'Loading 3D…',
  noWebGL:
    'This browser offers no 3D graphics (WebGL 2), so the graph stays in 2D. ' +
    'Everything else works as usual.',
  notLoaded:
    '3D could not be loaded, so the graph stays in 2D. Reload the page to try ' +
    'again.',
  lost:
    'The 3D drawing stopped working, so the graph is back in 2D. You can ' +
    'switch to 3D again.',
  dismiss: 'Dismiss message',
  gestures: [
    'Drag to turn · Drag a node to move it',
    'Shift-drag or two fingers: pan · Scroll or pinch: zoom',
    'Right-click or long press a node for menu',
  ],
};

/**
 * The defaults with those of the given texts that are of the same kind. The 3D
 * graph is named after the graph, unless it has a name of its own.
 */
export function resolveTexts(
  given: { readonly [K in keyof GraphTexts]?: unknown } | undefined,
): GraphTexts {
  const own = Object.entries(given ?? {}).filter(([key, value]) => {
    const standard: unknown = Object.hasOwn(DEFAULT_TEXTS, key)
      ? DEFAULT_TEXTS[key as keyof GraphTexts]
      : undefined;
    return Array.isArray(standard)
      ? Array.isArray(value) && value.every((line) => typeof line === 'string')
      : standard !== undefined && typeof value === typeof standard;
  });
  const texts: GraphTexts = { ...DEFAULT_TEXTS, ...Object.fromEntries(own) };
  return own.some(([key]) => key === 'graphName3D')
    ? texts
    : { ...texts, graphName3D: `${texts.graphName}, 3D` };
}
