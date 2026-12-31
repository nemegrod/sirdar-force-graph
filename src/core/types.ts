import type { GraphTexts, NodeAction } from './texts.js';

/** A node: its id and, optionally, its look. */
export interface GraphNode {
  /** Any text, unique among the nodes. */
  readonly id: string;
  /** The id when omitted. */
  readonly label?: string | undefined;
  /** The cluster of the node in the layout "grouped", and nothing else. */
  readonly group?: string | undefined;
  /**
   * The radius of a circle in px at 100 % zoom; 8 when omitted. A square has the
   * area of that circle, and an SVG shape reaches as far as its radius.
   */
  readonly size?: number | undefined;
  /**
   * The fill of a circle, square, sphere or cube, any CSS colour; `--sfg-node`
   * when omitted. An SVG shape takes it where the SVG says `currentColor`, and a
   * mesh when it has neither a `color` of its own nor `parts`.
   */
  readonly color?: string | undefined;
  /** `circle` when omitted. */
  readonly shape?: 'circle' | 'square' | SvgShape | undefined;
  /**
   * The form in 3D. When omitted `shape` decides: a sphere for a circle, a cube
   * for a square and a plate cut to the picture for an SVG shape.
   */
  readonly shape3D?: 'sphere' | 'cube' | GraphMesh | undefined;
  /** On top of `color`, and where that is drawn; `none` when omitted. */
  readonly pattern?: 'none' | 'dot' | 'hatch' | undefined;
  /**
   * A line inside the edge of a circle or square in 2D; none when omitted. An
   * SVG shape and the forms in 3D have none.
   */
  readonly border?: NodeBorder | undefined;
  /**
   * A whole number from 0: the row from the top in the layout "layered" and the
   * ring from the middle in "radial", in 2D. Once a shown node has one, links
   * and the focused node do not count for the rows and rings, levels that no
   * shown node has take no room, and nodes without one come last.
   */
  readonly level?: number | undefined;
  /** A picture inside the edge of the node, in 2D only; none when omitted. */
  readonly image?: NodeImage | undefined;
  /** Further texts that the search finds the node by; never displayed. */
  readonly searchTerms?: readonly string[] | undefined;
  /** A word or two on what the node is, displayed in the search result. */
  readonly caption?: string | undefined;
  /**
   * Spoken after the label, the caption when omitted; '' counts as given and
   * adds nothing.
   */
  readonly description?: string | undefined;
}

/** A line along the inside of the edge of a node, which is no bigger for it. */
export interface NodeBorder {
  /** Any CSS colour; `--sfg-text` when omitted. */
  readonly color?: string | undefined;
  /**
   * In px at 100 % zoom, at most the `size` of the node; 1 when omitted, and 0
   * for no border.
   */
  readonly width?: number | undefined;
  /** `solid` when omitted. */
  readonly line?: 'solid' | 'dashed' | undefined;
}

/** A picture in a node, cut to its edge. The browser fetches it. */
export interface NodeImage {
  /**
   * An address of http or https, one relative to the page, or `data:` of an
   * image type.
   */
  readonly src: string;
  /** Of the picture alone, from 0 to 1; 1 when omitted. */
  readonly opacity?: number | undefined;
}

/**
 * A picture as the shape of a node, made by `svgShape`. What is inside is not
 * part of the interface.
 */
export interface SvgShape {
  /** @internal */
  readonly drawing: unknown;
}

/**
 * A form in 3D, in one colour or in parts. x runs to the right, y up and z toward
 * the viewer, in any unit. It is not to be altered once it is given.
 */
export type GraphMesh = WholeMesh | MeshOfParts;

/** A mesh in one colour: its own, else that of the node. */
export interface WholeMesh {
  /** x, y and z of each corner, one after the other. */
  readonly corners: readonly number[];
  /**
   * Three numbers of corners, from 0, for each triangle; counterclockwise seen
   * from outside.
   */
  readonly triangles: readonly number[];
  /**
   * Of the whole form, any CSS colour; when omitted that of the node, and
   * `#8a8883` when the node has none.
   */
  readonly color?: string | undefined;
  readonly parts?: undefined;
}

/** A mesh in several colours, all its own; that of the node has no effect. */
export interface MeshOfParts {
  /** x, y and z of each corner, one after the other. All parts share them. */
  readonly corners: readonly number[];
  /** At least one. */
  readonly parts: readonly MeshPart[];
  readonly triangles?: undefined;
  readonly color?: undefined;
}

/** What has one colour in a mesh of several. */
export interface MeshPart {
  /** As those of a mesh, between the corners of the mesh. */
  readonly triangles: readonly number[];
  /** Any CSS colour; `#8a8883` for one that cannot be used. */
  readonly color: string;
}

/** A link from one node to another and, optionally, its look. */
export interface GraphLink {
  /** When omitted it is made of the ends, the label and the order of equals. */
  readonly id?: string | undefined;
  /** The id of the node the link comes from. */
  readonly source: string;
  /** The id of the node with the arrowhead. */
  readonly target: string;
  /** The name of the link; none when omitted. */
  readonly label?: string | undefined;
  /** `solid` when omitted. */
  readonly line?: 'solid' | 'dashed' | undefined;
  /** `filled` when omitted. */
  readonly arrow?: 'filled' | 'open' | undefined;
  /** Line and arrowhead, any CSS colour; `--sfg-link` when omitted. */
  readonly color?: string | undefined;
  /** The width of the line in px; 1 when omitted. */
  readonly width?: number | undefined;
  /**
   * The link does not keep its source in view when a neighbour of it is
   * collapsed, hidden or removed; false when omitted.
   */
  readonly weak?: boolean | undefined;
  /**
   * The name shows whatever the switch for link names says; false when omitted.
   */
  readonly labelAlways?: boolean | undefined;
  /** The name is set in italics; false when omitted. */
  readonly labelItalic?: boolean | undefined;
  /** At the middle of the link, in 2D only; none when omitted. */
  readonly mark?: LinkMark | undefined;
}

/** A small picture at the middle of a link, with a short text beside it. */
export interface LinkMark {
  /** `currentColor` in it takes the colour the link is drawn in. */
  readonly shape?: SvgShape | undefined;
  /** Cut as a name is; alone at the middle when there is no shape. */
  readonly text?: string | undefined;
}

export type LayoutKind = 'force' | 'layered' | 'radial' | 'grouped';

/** In the quantity that the slider steers. */
export interface SliderRange<Normal = number> {
  readonly min: number;
  /**
   * The value at the start, shown as 1x, and what "Reset layout" returns to.
   * The steps count from it, both ways.
   */
  readonly normal: Normal;
  readonly max: number;
  readonly step: number;
}

/** Strips along the edges of the element, in px. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The settings as they are in force. */
export interface ResolvedSettings {
  readonly layout: {
    /** The layout at the start; `force`. */
    readonly kind: LayoutKind;
    /** How strongly nodes are drawn to the middle; 0.05. */
    readonly centrePull: number;
    /** The distance in px beyond which nodes do not push each other; 600. */
    readonly repulsionReach: number;
  };
  readonly sliders: {
    /**
     * The size of the text in the graph in px, in 2D at 100 % zoom; 8 to 36 in
     * steps of 1. `normal` is what `--sfg-font-size` gives, unless one is given.
     */
    readonly textSize: SliderRange;
    /**
     * The distance in px between linked nodes; 30 to 200 in steps of 10,
     * normally 80.
     */
    readonly linkDistance: SliderRange;
    /**
     * How strongly nodes push each other away; 50 to 800 in steps of 50,
     * normally 300.
     */
    readonly repulsion: SliderRange;
    /**
     * The most nodes that are shown, in whole numbers; 100 to 3000 in steps of
     * 100. `normal` is null, which is no limit, unless one is given.
     */
    readonly limit: SliderRange<number | null>;
  };
  readonly spacing: {
    /** The room in px that a node keeps free around itself; 6. */
    readonly aroundNode: number;
    /** The least length of line in px between two linked nodes; 40. */
    readonly minLinkLength: number;
  };
  readonly tile: {
    /** The thickness in px of an SVG shape in 3D; 4. */
    readonly thickness: number;
  };
  readonly zoom: {
    /** 0.2; 1 is 100 %. */
    readonly min: number;
    /** 4 */
    readonly max: number;
    /** The most that fitting enlarges; 1.5. */
    readonly maxFit: number;
  };
  readonly selection: {
    /** The most nodes that can be selected at once, a whole number; 1. */
    readonly max: number;
  };
  readonly labels: {
    /** The characters after which a text on the graph is cut; 24. */
    readonly maxLength: number;
    /** The zoom below which text is hidden in 2D; 0.6. */
    readonly hideLinkNamesBelow: number;
    /** Whether node labels show at the start; true. */
    readonly nodes: boolean;
    /** Whether link names show at the start; false. */
    readonly links: boolean;
  };
  /** Room for the application's own panels; 0 on every side. */
  readonly insets: Insets;
  /** English. */
  readonly texts: GraphTexts;
}

export type Optional<T> = { readonly [K in keyof T]?: T[K] | undefined };

/** Every setting is optional by itself, as is each member of a slider. */
export type GraphSettings = {
  readonly [K in Exclude<keyof ResolvedSettings, 'sliders'>]?:
    Optional<ResolvedSettings[K]> | undefined;
} & {
  readonly sliders?:
    | {
        readonly [S in keyof ResolvedSettings['sliders']]?:
          Optional<SliderRange<number | null>> | undefined;
      }
    | undefined;
};

/**
 * Whether there is data to draw. It counts until it is 'ready' for the first
 * time.
 */
export type GraphStatus = 'ready' | 'waiting' | 'unavailable';

export type GraphNotice =
  /** Expanding showed nothing new; `away` neighbours are not shown. */
  | {
      readonly seq: number;
      readonly kind: 'expanded';
      readonly away: number;
    }
  | { readonly seq: number; readonly kind: 'nothingToCollapse' }
  /** More nodes than `selection.max`, which is `max`, were to be selected. */
  | {
      readonly seq: number;
      readonly kind: 'selectionFull';
      readonly max: number;
    };

/** What to do with an expansion that would pass the node limit. */
export type ExpansionAnswer = 'makeRoom' | 'focus' | 'cancel';

/** What is open over the graph. */
export type OpenPart =
  | {
      readonly kind: 'menu';
      readonly node: string;
      /** In px of the window. */
      readonly at: { readonly x: number; readonly y: number };
    }
  | { readonly kind: 'layout' | 'settings' | 'search' };

/** A snapshot of the graph. It stays the same object until something changes. */
export interface GraphState {
  readonly status: GraphStatus;
  /** The graph is on screen. */
  readonly drawn: boolean;
  /** The last of `selected`. */
  readonly selection: GraphNode | null;
  /** Every selected node, in the order chosen. */
  readonly selected: readonly GraphNode[];
  readonly highlight: GraphNode | null;
  readonly focus: {
    readonly node: GraphNode;
    /** Why the focused node is not shown itself. */
    readonly away: 'removed' | 'hidden' | 'filtered' | null;
    readonly hasNeighbours: boolean;
    /** The focused node not counted. */
    readonly filteredMembers: number;
  } | null;
  readonly nodes: { readonly shown: number; readonly all: number };
  readonly links: { readonly shown: number; readonly all: number };
  /** Hidden in the view in question, removed ones not counted. */
  readonly hidden: number;
  readonly removed: number;
  /** The node limit in force and how many nodes it leaves out; null: none. */
  readonly limit: { readonly nodes: number; readonly over: number } | null;
  /** An expansion that would pass the limit and waits for `answerExpansion`. */
  readonly expansion: {
    readonly node: GraphNode;
    /** How many nodes it would add. */
    readonly adds: number;
    /** How many of them find room when others make way. */
    readonly fits: number;
    /** How many are hidden to make that room. */
    readonly hides: number;
  } | null;
  readonly message: 'noNodes' | 'nothingShown' | null;
  /** In the mode in view. */
  readonly anyPinned: boolean;
  readonly layout: LayoutKind;
  readonly linkDistance: number;
  readonly repulsion: number;
  /** The size of the text in the graph, in px. */
  readonly textSize: number;
  /** What 1x of the sliders is. */
  readonly normal: {
    readonly textSize: number;
    readonly linkDistance: number;
    readonly repulsion: number;
  };
  readonly nodeLabels: boolean;
  readonly linkLabels: boolean;
  readonly zoom: { readonly atMin: boolean; readonly atMax: boolean };
  readonly mode: '2d' | 'loading' | '3d';
  readonly notice3D: 'noWebGL' | 'notLoaded' | 'lost' | null;
  /** `load3D` is given. */
  readonly can3D: boolean;
  readonly used3D: boolean;
  readonly notice: GraphNotice | null;
  readonly open: OpenPart | null;
  /** The data that could not be used. */
  readonly ignored: {
    readonly nodes: readonly GraphNode[];
    readonly links: readonly GraphLink[];
  };
}

/** Why a node is not shown. */
export interface HiddenReason {
  readonly kind: 'removed' | 'notInFocus' | 'filtered' | 'hidden' | 'limit';
  /** From the texts, or the application's own word. */
  readonly text: string;
}

export interface NodeState {
  readonly node: GraphNode;
  readonly shown: boolean;
  /** Empty when the node is shown. */
  readonly reasons: readonly HiddenReason[];
  /** Whether `show` has an effect. */
  readonly canShow: boolean;
  /** In the mode in view. */
  readonly pinned: boolean;
  /** The links of the node, a loop once. */
  readonly links: number;
  /** Null: the action has an effect. */
  readonly unavailable: {
    readonly focus: 'removed' | 'filtered' | null;
    readonly expand: 'notShown' | 'noNeighbours' | 'allShown' | null;
    readonly collapse: 'notShown' | 'nothingToCollapse' | null;
  };
  /** The colour as drawn; null when none was given that can be used. */
  readonly color: string | null;
  readonly pattern: 'none' | 'dot' | 'hatch';
}

export interface SearchResult {
  readonly matches: readonly GraphNode[];
  readonly total: number;
}

/** The module `sirdar-force-graph/3d`. */
export interface Graph3DModule {
  /** @internal */
  readonly createStage3D: (...args: never[]) => unknown;
}
export type Load3D = () => Promise<Graph3DModule>;

export type NodeTooltip<C> = (
  node: GraphNode,
  info: { readonly links: number; readonly pinned: boolean },
) => C;
export type LinkTooltip<C> = (
  link: GraphLink,
  ends: { readonly source: GraphNode; readonly target: GraphNode },
) => C;

export interface GraphOptions {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
  readonly settings?: GraphSettings | undefined;
  /** 'ready' when omitted. */
  readonly status?: GraphStatus | undefined;
  /** What the user can do with a node, on every route; all when omitted. */
  readonly menu?: readonly NodeAction[] | false | undefined;
  /** Loads the 3D graph; without it there is none. */
  readonly load3D?: Load3D | undefined;
  readonly isVisible?: ((node: GraphNode) => boolean) | undefined;
  readonly isLinkVisible?: ((link: GraphLink) => boolean) | undefined;
  /** Asked for the nodes that `isVisible` keeps away. */
  readonly whyHidden?: ((node: GraphNode) => readonly string[]) | undefined;
  /** Null or '': no tooltip. */
  readonly nodeTooltip?: NodeTooltip<string | Element | null> | undefined;
  readonly linkTooltip?: LinkTooltip<string | Element | null> | undefined;
  /** The selection is another: its last node, and all of them. */
  readonly onSelect?:
    | ((node: GraphNode | null, selected: readonly GraphNode[]) => void)
    | undefined;
  /** "Show it" is asked for a node that `isVisible` keeps away. */
  readonly onReveal?: ((node: GraphNode) => void) | undefined;
  /**
   * The menu of a node is asked for, at a point of the window. `inSelection`:
   * it is one of two or more selected nodes.
   */
  readonly onNodeMenu?:
    | ((
        node: GraphNode,
        at: { readonly x: number; readonly y: number },
        info: { readonly inSelection: boolean },
      ) => void)
    | undefined;
  readonly onChange?: ((state: GraphState) => void) | undefined;
  /** The graph has failed and is destroyed; `reportError` when omitted. */
  readonly onFail?: ((error: unknown) => void) | undefined;
}

/**
 * Reads and commands a graph. An unknown id, a command that does not apply and
 * any call after `destroy` do nothing. The methods may be called detached.
 */
export interface ForceGraphHandle {
  state(this: void): GraphState;
  node(this: void, id: string): NodeState | null;
  settings(this: void): ResolvedSettings;
  /** At most `limit` matches, 50 when omitted. */
  search(this: void, text: string, limit?: number): SearchResult;
  /** Returns the function that ends the subscription. */
  subscribe(this: void, listener: () => void): () => void;

  select(this: void, id: string | null): void;
  /**
   * Replaces the selection. Only nodes that are shown count, and more of them
   * than `selection.max` change nothing but the notice.
   */
  selectNodes(this: void, ids: readonly string[]): void;
  highlight(this: void, id: string | null): void;
  centre(this: void, id: string): void;
  focus(this: void, id: string): void;
  showFullGraph(this: void): void;
  expand(this: void, id: string): void;
  /**
   * Answers the expansion that `state().expansion` tells of: hides nodes with a
   * single link to make room, focuses on the node instead, or does nothing.
   */
  answerExpansion(this: void, answer: ExpansionAnswer): void;
  collapse(this: void, id: string): void;
  hide(this: void, id: string): void;
  remove(this: void, id: string): void;
  bringAllBack(this: void): void;
  /** Undoes what keeps the node out of view; then focuses on it when asked. */
  show(
    this: void,
    id: string,
    options?: { readonly focus?: boolean | undefined },
  ): void;
  /**
   * Pins a shown node where it stands, in the mode in view, as if it had been
   * dropped there. Nothing before the graph is drawn.
   */
  pin(this: void, id: string): void;
  /** In the mode in view. */
  unpin(this: void, id: string): void;
  unpinAll(this: void): void;

  zoomIn(this: void): void;
  zoomOut(this: void): void;
  fit(this: void): void;
  centreView(this: void): void;

  setLayout(this: void, kind: LayoutKind): void;
  resetLayout(this: void): void;
  /** `final` is false while a slider moves, and true when omitted. */
  setLinkDistance(this: void, value: number, final?: boolean): void;
  setRepulsion(this: void, value: number, final?: boolean): void;
  /** In px. Moves no node; `final` is there as with the others. */
  setTextSize(this: void, value: number, final?: boolean): void;
  /** A whole number from 1; nothing without a limit in force. */
  setLimit(this: void, nodes: number): void;
  setNodeLabels(this: void, on: boolean): void;
  setLinkLabels(this: void, on: boolean): void;

  /** '2d' while the 3D graph loads gives up. */
  switchTo(this: void, mode: '2d' | '3d'): void;
  dismissNotice3D(this: void): void;

  /** Closes the part that is open. */
  open(this: void, part: OpenPart): void;
  /** Only a part of that kind, when given. */
  close(this: void, kind?: OpenPart['kind']): void;
  /** Room that parts over the graph take, inside the insets. */
  reserve(this: void, strips: Partial<Insets>): void;
  /** Puts keyboard focus on the graph, without a pan. */
  takeFocus(this: void): void;
}

export interface ForceGraphInstance extends ForceGraphHandle {
  /** Replaces the given members; `undefined` returns to the default. */
  update(this: void, changes: Partial<GraphOptions>): void;
  /** Ends the graph and leaves the element as it was. */
  destroy(this: void): void;
}
