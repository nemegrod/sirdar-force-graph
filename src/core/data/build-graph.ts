import type { GraphLink, GraphNode, GraphState } from '../types.js';
import { imageAddress } from './address.js';
import { isColour } from './colour.js';
import { compareCodePoints } from './compare-code-points.js';
import { formReader, halfWidth } from './forms.js';
import type { FormReader, NodeForms } from './forms.js';
import type {
  Graph,
  LinkId,
  ModelBorder,
  ModelImage,
  ModelLink,
  ModelMark,
  ModelNode,
  NodeId,
} from './graph.js';

/** The radius of a circle that is given no size. */
const DEFAULT_SIZE = 8;

/** What the application's data comes to. */
export interface Intake {
  readonly graph: Graph;
  /** The application's own objects, for its functions. */
  readonly given: {
    readonly nodes: ReadonlyMap<NodeId, GraphNode>;
    readonly links: ReadonlyMap<LinkId, GraphLink>;
  };
  /** What stands twice or has no node at an end. */
  readonly ignored: GraphState['ignored'];
  /** The nodes with a `shape`, `shape3D` or `image` that cannot be used. */
  readonly unusable: readonly NodeId[];
}

/**
 * Builds the graph from what the application gives, which is not altered. A
 * drawing or mesh that is equal to one of the graph before is taken from there.
 */
export function buildGraph(
  nodes: readonly GraphNode[],
  links: readonly GraphLink[],
  before: Graph | null = null,
): Intake {
  const givenNodes = new Map<NodeId, GraphNode>();
  const ignoredNodes: GraphNode[] = [];
  for (const node of nodes) {
    if (typeof node?.id !== 'string' || givenNodes.has(node.id)) {
      ignoredNodes.push(node);
    } else {
      givenNodes.set(node.id, node);
    }
  }

  const read = formReader(before);
  const givenLinks = new Map<LinkId, GraphLink>();
  const ignoredLinks: GraphLink[] = [];
  const equals = new Map<string, number>();
  const clean: Omit<ModelLink, 'bend'>[] = [];
  for (const link of links) {
    if (!givenNodes.has(link?.source) || !givenNodes.has(link.target)) {
      ignoredLinks.push(link);
      continue;
    }
    const id = linkId(link, equals);
    if (givenLinks.has(id)) {
      ignoredLinks.push(link);
      continue;
    }
    givenLinks.set(id, link);
    clean.push(toModelLink(id, link, read));
  }
  const modelLinks = numberBends(clean);

  const linksByNode = new Map<NodeId, ModelLink[]>();
  const neighbours = new Map<NodeId, Set<NodeId>>();
  for (const id of givenNodes.keys()) {
    linksByNode.set(id, []);
    neighbours.set(id, new Set());
  }
  for (const link of modelLinks) {
    const { source, target } = link;
    linksByNode.get(source)?.push(link);
    if (source === target) continue;
    linksByNode.get(target)?.push(link);
    neighbours.get(source)?.add(target);
    neighbours.get(target)?.add(source);
  }

  const imageOf = imageReader(before);
  const modelNodes = new Map<NodeId, ModelNode>();
  const unusable: NodeId[] = [];
  for (const [id, node] of givenNodes) {
    const { usable, ...forms } = read.node(node);
    const image = imageOf(node.image);
    if (!usable || (image === null && node.image !== undefined)) {
      unusable.push(id);
    }
    const linkCount = linksByNode.get(id)?.length ?? 0;
    modelNodes.set(id, toModelNode(node, forms, image, linkCount));
  }

  return {
    graph: Object.freeze<Graph>({
      nodes: modelNodes,
      links: modelLinks,
      linksByNode,
      neighbours,
    }),
    given: { nodes: givenNodes, links: givenLinks },
    ignored: { nodes: ignoredNodes, links: ignoredLinks },
    unusable,
  };
}

/** An id of the application's, or one that tells the link from its equals. */
function linkId(link: GraphLink, equals: Map<string, number>): LinkId {
  if (typeof link.id === 'string') return `g:${link.id}`;
  const look = [link.source, link.target, textOf(link.label) || null];
  const key = JSON.stringify(look);
  const before = equals.get(key) ?? 0;
  equals.set(key, before + 1);
  return `d:${JSON.stringify([...look, before])}`;
}

function toModelNode(
  node: GraphNode,
  forms: NodeForms,
  image: ModelImage | null,
  linkCount: number,
): ModelNode {
  const label = textOf(node.label) || node.id;
  const size = positive(node.size) ?? DEFAULT_SIZE;
  const { pattern, searchTerms } = node;
  return {
    id: node.id,
    label,
    spoken: textOf(node.description),
    caption: textOf(node.caption),
    group: textOf(node.group),
    size,
    ...forms,
    radius: halfWidth(size, forms.square),
    color: colourOf(node.color),
    pattern: pattern === 'dot' || pattern === 'hatch' ? pattern : 'none',
    border: forms.picture === null ? borderOf(node.border, size) : null,
    level: levelOf(node.level),
    image,
    terms: [label, ...(Array.isArray(searchTerms) ? searchTerms : [])].flatMap(
      (term: unknown) => textOf(term)?.trim().toLowerCase() || [],
    ),
    linkCount,
  };
}

/** Each member that cannot be used counts as omitted by itself. */
function borderOf(value: unknown, size: number): ModelBorder | null {
  if (typeof value !== 'object' || value === null) return null;
  const { color, width, line } = value as Record<string, unknown>;
  if (width === 0) return null;
  return {
    color: colourOf(color),
    width: Math.min(positive(width) ?? 1, size),
    dashed: line === 'dashed',
  };
}

/** Null for an image without an address that can be used. */
function imageReader(
  before: Graph | null,
): (value: unknown) => ModelImage | null {
  // What an address was read as is read as itself. A picture of megabytes is so
  // read once, and not for each node and each delivery.
  const known = new Set<unknown>();
  for (const { image } of before?.nodes.values() ?? []) {
    if (image !== null) known.add(image.src);
  }
  return (value) => {
    if (typeof value !== 'object' || value === null) return null;
    const { src: given, opacity } = value as Record<string, unknown>;
    const src = known.has(given) ? (given as string) : imageAddress(given);
    if (src === null) return null;
    known.add(src);
    const usable = typeof opacity === 'number' && opacity >= 0 && opacity <= 1;
    return { src, opacity: usable ? opacity : 1 };
  };
}

function toModelLink(
  id: LinkId,
  link: GraphLink,
  read: FormReader,
): Omit<ModelLink, 'bend'> {
  return {
    id,
    source: link.source,
    target: link.target,
    name: textOf(link.label) || null,
    dashed: link.line === 'dashed',
    open: link.arrow === 'open',
    color: colourOf(link.color),
    width: positive(link.width) ?? 1,
    weak: link.weak === true,
    always: link.labelAlways === true,
    italic: link.labelItalic === true,
    mark: markOf(link.mark, read),
  };
}

/** Null for a mark with neither a shape nor a text that can be used. */
function markOf(value: unknown, read: FormReader): ModelMark | null {
  if (typeof value !== 'object' || value === null) return null;
  const { shape, text: given } = value as Record<string, unknown>;
  const picture = read.drawing(shape);
  const text = textOf(given) || null;
  return picture === null && text === null ? null : { picture, text };
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function levelOf(value: unknown): number | null {
  return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : null;
}

function colourOf(value: unknown): string | null {
  return typeof value === 'string' && isColour(value) ? value : null;
}

/** Numbers the links between the same two nodes, in either direction. */
function numberBends(
  links: readonly Omit<ModelLink, 'bend'>[],
): readonly ModelLink[] {
  const paired = links.map((link) => {
    const { source, target } = link;
    const flipped = compareCodePoints(source, target) > 0;
    const pair = JSON.stringify(flipped ? [target, source] : [source, target]);
    return { link, flipped, pair };
  });

  const counts = new Map<string, number>();
  for (const { pair } of paired) counts.set(pair, (counts.get(pair) ?? 0) + 1);

  const numbered = new Map<string, number>();
  return paired.map(({ link, flipped, pair }) => {
    const index = numbered.get(pair) ?? 0;
    numbered.set(pair, index + 1);
    return { ...link, bend: { index, count: counts.get(pair) ?? 1, flipped } };
  });
}
