import type { Filter, ModelLink, NodeId } from '../data/graph.js';
import type {
  ExpansionAnswer,
  GraphNotice,
  HiddenReason,
  LayoutKind,
} from '../types.js';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A place in the space of the 3D graph: y up, z toward the front viewer. */
export interface Point3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface FocusState {
  readonly root: NodeId;
  /** The root included. A member need not be shown. */
  readonly members: ReadonlySet<NodeId>;
  /** Each member but the root, to the node that brought it in first. */
  readonly broughtInBy: ReadonlyMap<NodeId, NodeId>;
  /** Hidden in this focus, and members all of them. */
  readonly hidden: ReadonlySet<NodeId>;
  /** Removed since the full graph was left, also under an earlier root. */
  readonly removed: ReadonlySet<NodeId>;
}

/** A camera movement, to be carried out once per `seq`. */
export type CameraRequest =
  | { readonly seq: number; readonly kind: 'fitAndFollow' }
  | { readonly seq: number; readonly kind: 'centre'; readonly node: NodeId }
  | {
      readonly seq: number;
      readonly kind: 'restore';
      readonly thenCentre: NodeId | null;
    };

/** Everything the user chose. */
export interface ViewState {
  /** The last of `selected`, or null when that is empty. */
  readonly selection: NodeId | null;
  /** In the order chosen. */
  readonly selected: readonly NodeId[];
  /** The one selected node, when it was chosen while it was not shown. */
  readonly unseen: NodeId | null;
  readonly highlight: NodeId | null;
  readonly focus: FocusState | null;
  /** Hidden in the full graph; without effect during a focus. */
  readonly hidden: ReadonlySet<NodeId>;
  /** Removed from the full graph and from every focus. */
  readonly removed: ReadonlySet<NodeId>;
  readonly nodeLabels: boolean;
  readonly linkLabels: boolean;
  readonly layout: LayoutKind;
  readonly linkDistance: number;
  readonly repulsion: number;
  /** In px; null until one is chosen: as the style sheet has it. */
  readonly textSize: number | null;
  /** Rises when a slider value is final. */
  readonly layoutCommit: number;
  /** Rises when the layout is reset. */
  readonly layoutReset: number;
  /** Who is pinned in 2D; the stage knows where. */
  readonly pins: ReadonlySet<NodeId>;
  /**
   * Who is pinned in 3D, and where. The places stand here because the 3D stage
   * ends with every stay in 3D.
   */
  readonly pins3D: ReadonlyMap<NodeId, Point3D>;
  readonly camera: CameraRequest;
  readonly notice: GraphNotice | null;
  /** A node that shows as soon as the application's filter lets it in. */
  readonly awaiting: { readonly node: NodeId; readonly focus: boolean } | null;
  /** The most nodes that are shown; null: no limit. */
  readonly limit: number | null;
  /** The nodes that only the limit leaves out. */
  readonly over: ReadonlySet<NodeId>;
  /**
   * The nodes that an expansion or "Show it" has brought in: the last call
   * first, those of one call in the order given.
   */
  readonly called: readonly NodeId[];
  /** An expansion of this node would pass the limit, and waits for an answer. */
  readonly asking: NodeId | null;
}

/** What decides which nodes and links are shown. */
export type ShownBy = Pick<
  ViewState,
  'focus' | 'hidden' | 'removed' | 'over'
> & {
  readonly filter: Filter;
};

export type ViewAction =
  | {
      readonly type:
        | 'selectNode'
        /** Adds the node to the selection, or takes it out. */
        | 'toggleNode'
        | 'focusNode'
        | 'expandNode'
        | 'collapseNode'
        | 'hideNode'
        | 'removeNode'
        | 'highlightNode'
        | 'centreNode'
        | 'pinNode'
        | 'unpinNode'
        | 'unpinNode3D';
      readonly node: NodeId;
    }
  | { readonly type: 'selectNodes'; readonly nodes: readonly NodeId[] }
  | {
      readonly type: 'revealNode';
      readonly node: NodeId;
      /** Focuses on the node as well. */
      readonly focus: boolean;
    }
  | {
      readonly type: 'pinNode3D';
      readonly node: NodeId;
      readonly at: Point3D;
    }
  | {
      readonly type:
        | 'clearSelection'
        | 'showFullGraph'
        | 'bringAllBack'
        | 'clearHighlight'
        | 'resetLayout'
        | 'unpinAll'
        | 'unpinAll3D'
        | 'stageEscape';
    }
  | {
      readonly type: 'setNodeLabels' | 'setLinkLabels';
      readonly on: boolean;
    }
  | { readonly type: 'setLayout'; readonly layout: LayoutKind }
  | {
      readonly type: 'setLinkDistance' | 'setRepulsion';
      readonly value: number;
      /** False while the slider is still moving. */
      readonly final: boolean;
    }
  | { readonly type: 'setLimit' | 'setTextSize'; readonly value: number }
  | { readonly type: 'answerExpansion'; readonly answer: ExpansionAnswer }
  | { readonly type: 'dismissNotice'; readonly seq: number }
  | {
      /** The application's filter keeps others away than before. */
      readonly type: 'filterChanged';
      /** The last camera request that has been drawn. */
      readonly committedSeq: number;
    }
  /** The graph is another: what names a node that is gone goes. */
  | { readonly type: 'dataChanged' }
  | {
      readonly type: 'settingsChanged';
      /** The starting values that are others than before. */
      readonly changed: StartingValues;
    }
  /** All that the application gave at once has been taken over. */
  | { readonly type: 'updated' };

/** Settings that the user can change afterwards. */
export type StartingValues = Partial<
  Pick<
    ViewState,
    | 'layout'
    | 'linkDistance'
    | 'repulsion'
    | 'textSize'
    | 'nodeLabels'
    | 'linkLabels'
    | 'limit'
  >
>;

/** What expanding and collapsing a shown node would do. */
export interface NodeOffers {
  /** `some`: a neighbour is not shown, whatever the reason. */
  readonly expand: 'some' | 'noNeighbour' | 'allShown';
  /** A neighbour would go. */
  readonly collapse: boolean;
}

/** What the view state makes of the graph. */
export interface DerivedView {
  readonly shownNodes: ReadonlySet<NodeId>;
  readonly shownLinks: readonly ModelLink[];
  /** Empty when the node is shown; in the order of the type. */
  hiddenReasons(this: void, node: NodeId): readonly HiddenReason['kind'][];
  /** Computed when asked, for a shown node. */
  offers(this: void, node: NodeId): NodeOffers;
  /** The nodes hidden in the view in question, less the removed ones. */
  readonly hiddenCount: number;
  readonly removedCount: number;
  /** Members of the focus, the root excluded, that only the filter keeps away. */
  readonly filteredMembers: number;
  /** Why the root is not shown. */
  readonly rootAway: 'removed' | 'hidden' | 'filtered' | null;
  /** The root has no neighbour in the full graph. */
  readonly rootIsolated: boolean;
  readonly message: 'noNodes' | 'nothingShown' | null;
}

/** The commands of the stage that the view controls call. */
export interface StageHandle {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  centreView(): void;
  unpinAll(): void;
}

/** Tells which zoom button is disabled. */
export interface ZoomLimits {
  readonly atMin: boolean;
  readonly atMax: boolean;
}
