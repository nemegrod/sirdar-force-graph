import type { Drawing, NodeForms } from './forms.js';

/** The id the application gave the node. */
export type NodeId = string;
/** Made at the intake; never the id the application gave the link. */
export type LinkId = string;

/** A node with clean values only. */
export interface ModelNode extends NodeForms {
  readonly id: NodeId;
  /** Never empty. */
  readonly label: string;
  /** Spoken after the label; '' for nothing, null when none was given. */
  readonly spoken: string | null;
  readonly caption: string | null;
  readonly group: string | null;
  /** As given, in px at 100 % zoom. */
  readonly size: number;
  /** Half the width in 2D, in px at 100 % zoom. */
  readonly radius: number;
  readonly color: string | null;
  readonly pattern: 'none' | 'dot' | 'hatch';
  /** Null for none, and on a picture. */
  readonly border: ModelBorder | null;
  /** A whole number from 0, in the layouts with rows or rings. */
  readonly level: number | null;
  readonly image: ModelImage | null;
  /** Label and search terms, trimmed and lower-cased, without blank ones. */
  readonly terms: readonly string[];
  /** Links of the full graph that touch the node, a loop once. */
  readonly linkCount: number;
}

export interface ModelBorder {
  readonly color: string | null;
  /** Above 0 and at most the size of the node. */
  readonly width: number;
  readonly dashed: boolean;
}

export interface ModelImage {
  /** An address that has passed `imageAddress`. */
  readonly src: string;
  readonly opacity: number;
}

/** A link with clean values only. */
export interface ModelLink {
  readonly id: LinkId;
  readonly source: NodeId;
  readonly target: NodeId;
  readonly name: string | null;
  readonly dashed: boolean;
  /** An open arrowhead. */
  readonly open: boolean;
  readonly color: string | null;
  readonly width: number;
  readonly weak: boolean;
  /** The name shows whatever the switch says. */
  readonly always: boolean;
  readonly italic: boolean;
  readonly mark: ModelMark | null;
  /**
   * The place of the link among all links between the same two nodes.
   * `flipped` is true when it runs from the larger to the smaller id.
   */
  readonly bend: {
    readonly index: number;
    readonly count: number;
    readonly flipped: boolean;
  };
}

/** Never without both. */
export interface ModelMark {
  readonly picture: Drawing | null;
  /** Not empty. */
  readonly text: string | null;
}

/** The full graph. Every node is a key of all three maps. */
export interface Graph {
  /** In the order given. */
  readonly nodes: ReadonlyMap<NodeId, ModelNode>;
  /** In the order given. */
  readonly links: readonly ModelLink[];
  /** Every link that touches the node, a loop once. */
  readonly linksByNode: ReadonlyMap<NodeId, readonly ModelLink[]>;
  /** In both directions, never the node itself. */
  readonly neighbours: ReadonlyMap<NodeId, ReadonlySet<NodeId>>;
}

/** What the application's own filter keeps away. */
export interface Filter {
  /** Each node with the application's words; empty: the default word. */
  readonly nodes: ReadonlyMap<NodeId, readonly string[]>;
  readonly links: ReadonlySet<LinkId>;
}
