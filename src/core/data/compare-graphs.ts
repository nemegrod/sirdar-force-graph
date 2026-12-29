import type { Graph, LinkId, ModelLink, ModelNode, NodeId } from './graph.js';

/** What is another in new data. */
export interface GraphDiff {
  /**
   * Nodes or links came or went, or a link has other ends or another place
   * among those between the same two nodes.
   */
  readonly structure: boolean;
  /** A node is in another group. */
  readonly groups: boolean;
  /** A node gives another level. */
  readonly levels: boolean;
  /** A node has another size or form in 2D. */
  readonly size: boolean;
  /** A node has another size or form in 3D. */
  readonly size3D: boolean;
  /** What is in both and is drawn or spoken otherwise. */
  readonly look: {
    readonly nodes: ReadonlySet<NodeId>;
    readonly links: ReadonlySet<LinkId>;
  };
}

/** Null when nothing differs; the order given does not count. */
export function compareGraphs(before: Graph, after: Graph): GraphDiff | null {
  let structure =
    before.nodes.size !== after.nodes.size ||
    before.links.length !== after.links.length;
  let groups = false;
  let levels = false;
  let size = false;
  let size3D = false;
  let unseen = false;
  const nodes = new Set<NodeId>();
  const links = new Set<LinkId>();

  for (const [id, node] of after.nodes) {
    const old = before.nodes.get(id);
    if (old === undefined) {
      structure = true;
      continue;
    }
    if (old.group !== node.group) groups = true;
    if (old.level !== node.level) levels = true;
    // Equal drawings and meshes are one object since the intake.
    const resized =
      old.radius !== node.radius ||
      old.square !== node.square ||
      old.picture !== node.picture;
    const resized3D = old.size !== node.size || old.form3D !== node.form3D;
    if (resized) size = true;
    if (resized3D) size3D = true;
    if (resized || resized3D || !looksSame(old, node)) nodes.add(id);
    if (!sameTexts(old.terms, node.terms)) unseen = true;
  }

  const known = new Map(before.links.map((link) => [link.id, link]));
  for (const link of after.links) {
    const old = known.get(link.id);
    if (old === undefined || !joinsSame(old, link)) structure = true;
    if (old === undefined) continue;
    if (!linkLooksSame(old, link)) links.add(link.id);
    if (old.weak !== link.weak) unseen = true;
  }

  // A node with another size or form is among the nodes.
  return structure || groups || levels || unseen || nodes.size + links.size > 0
    ? { structure, groups, levels, size, size3D, look: { nodes, links } }
    : null;
}

function looksSame(a: ModelNode, b: ModelNode): boolean {
  return (
    a.label === b.label &&
    a.spoken === b.spoken &&
    a.caption === b.caption &&
    a.color === b.color &&
    a.pattern === b.pattern &&
    a.border?.color === b.border?.color &&
    a.border?.width === b.border?.width &&
    a.border?.dashed === b.border?.dashed &&
    a.image?.src === b.image?.src &&
    a.image?.opacity === b.image?.opacity
  );
}

function linkLooksSame(a: ModelLink, b: ModelLink): boolean {
  return (
    a.name === b.name &&
    a.dashed === b.dashed &&
    a.open === b.open &&
    a.color === b.color &&
    a.width === b.width &&
    a.always === b.always &&
    a.italic === b.italic &&
    a.mark?.picture === b.mark?.picture &&
    a.mark?.text === b.mark?.text
  );
}

function joinsSame(a: ModelLink, b: ModelLink): boolean {
  return (
    a.source === b.source &&
    a.target === b.target &&
    a.bend.index === b.bend.index &&
    a.bend.count === b.bend.count &&
    a.bend.flipped === b.bend.flipped
  );
}

function sameTexts(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((text, index) => text === b[index]);
}

/**
 * The application's objects after a new delivery. One with equal content stays
 * the object from before, and so does the whole map when all of them stay.
 */
export function keepEqual<K, T>(
  before: ReadonlyMap<K, T>,
  after: ReadonlyMap<K, T>,
): ReadonlyMap<K, T> {
  let same = before.size === after.size;
  const kept = new Map<K, T>();
  // One memory for all items: what many of them share is compared once.
  let met: Met = new Map();
  for (const [id, item] of after) {
    const old = before.get(id);
    if (old !== undefined && sameContent(old, item, met)) {
      kept.set(id, old);
    } else {
      kept.set(id, item);
      same = false;
      // After a failure it may hold pairs that were never finished.
      if (old !== undefined) met = new Map();
    }
  }
  return same ? before : kept;
}

/** Pairs of objects under comparison, or found equal. */
type Met = Map<object, Set<object>>;

/**
 * True for the same value, and for arrays and plain objects whose members have
 * equal content at every depth. A function, a date, an instance of a class or an
 * array with a gap is equal only to itself.
 */
export function sameContent(
  a: unknown,
  b: unknown,
  met: Met = new Map(),
): boolean {
  const waiting: [unknown, unknown][] = [[a, b]];
  for (let pair = waiting.pop(); pair; pair = waiting.pop()) {
    const [x, y] = pair;
    if (Object.is(x, y)) continue;
    if (!isObject(x) || !isObject(y)) return false;
    const partners = met.get(x) ?? new Set();
    // Not compared again, so that circular data ends.
    if (partners.has(y)) continue;
    met.set(x, partners.add(y));

    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) {
        // The length may be claimed, and far more than there is memory for.
        if (!(i in x)) return false;
        waiting.push([x[i], y[i]]);
      }
    } else if (isPlain(x) && isPlain(y)) {
      const keys = Object.keys(x);
      if (keys.length !== Object.keys(y).length) return false;
      for (const key of keys) {
        if (!Object.hasOwn(y, key)) return false;
        waiting.push([x[key], y[key]]);
      }
    } else {
      return false;
    }
  }
  return true;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isPlain(value: object): value is Record<string, unknown> {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
