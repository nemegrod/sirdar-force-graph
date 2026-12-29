import type { GraphLink, GraphNode, GraphState } from '../types.js';
import { isColour } from './colour.js';
import { compareCodePoints } from './compare-code-points.js';
import type { Graph, LinkId, ModelLink, ModelNode, NodeId } from './graph.js';

/** The radius of a circle that is given no size. */
const DEFAULT_SIZE = 8;
/** Half the side of a square over the radius of the circle of equal area. */
const SQUARE_HALF = Math.sqrt(Math.PI) / 2;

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
}

/** Builds the graph from what the application gives, which is not altered. */
export function buildGraph(
  nodes: readonly GraphNode[],
  links: readonly GraphLink[],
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
    clean.push(toModelLink(id, link));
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

  return {
    graph: Object.freeze<Graph>({
      nodes: new Map(
        [...givenNodes].map(([id, node]) => [
          id,
          toModelNode(node, linksByNode.get(id)?.length ?? 0),
        ]),
      ),
      links: modelLinks,
      linksByNode,
      neighbours,
    }),
    given: { nodes: givenNodes, links: givenLinks },
    ignored: { nodes: ignoredNodes, links: ignoredLinks },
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

function toModelNode(node: GraphNode, linkCount: number): ModelNode {
  const label = textOf(node.label) || node.id;
  const square = node.shape === 'square';
  const size = positive(node.size) ?? DEFAULT_SIZE;
  const { pattern, searchTerms } = node;
  return {
    id: node.id,
    label,
    spoken: textOf(node.description),
    caption: textOf(node.caption),
    group: textOf(node.group),
    square,
    radius: square ? size * SQUARE_HALF : size,
    color: colourOf(node.color),
    pattern: pattern === 'dot' || pattern === 'hatch' ? pattern : 'none',
    terms: [label, ...(Array.isArray(searchTerms) ? searchTerms : [])].flatMap(
      (term: unknown) => textOf(term)?.trim().toLowerCase() || [],
    ),
    linkCount,
  };
}

function toModelLink(id: LinkId, link: GraphLink): Omit<ModelLink, 'bend'> {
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
  };
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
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
