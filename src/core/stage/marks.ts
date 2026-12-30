import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import type { Drawing } from '../data/forms.js';
import type {
  Graph,
  LinkId,
  ModelBorder,
  ModelImage,
  ModelLink,
  ModelMark,
  ModelNode,
  NodeId,
} from '../data/graph.js';
import { cutLabel } from '../cut-label.js';
import { bandsOf, dashCount, edgeBox, lowest, ringPath } from './contour.js';
import {
  linkLabelPlace,
  linkPath,
  loopLabelPlace,
  loopPath,
} from './geometry.js';
import type { LabelPlace, NodeOutline } from './geometry.js';
import type { Images } from './images.js';
import type { SimNode } from './layout-engine.js';

const NONE: ReadonlySet<LinkId> = new Set();

type Layer = Selection<SVGGElement, unknown, null, undefined>;
export type Defs = Selection<SVGDefsElement, unknown, null, undefined>;

/** How far the middle of each ring lies outside the node's outline. */
export const SELECTED_RING = 4;
export const HIGHLIGHT_RING = 8;
const KEYBOARD_RING = 12;
/** The room between a node and its label. */
export const LABEL_GAP = 3;
/** A larger picture has round rings: an exact one would take too long. */
const LARGEST_RINGED = 500;
/** A pattern of more dashes and gaps could stop the browser. */
const MOST_DASHES = 1_000;
/** The rounding of the corners of a square node. */
const CORNER = 2;
/** The pointer acts on a node at least this far from its middle. */
export const HIT_RADIUS = 10;

function nodeOf(graph: Graph, id: NodeId): ModelNode {
  const node = graph.nodes.get(id);
  if (node === undefined) throw new Error('unknown node');
  return node;
}

/** The mark under the pointer. */
export type HoverContent =
  | { readonly kind: 'node'; readonly node: NodeId; readonly pinned: boolean }
  | { readonly kind: 'link'; readonly link: ModelLink };

interface NodeDress {
  readonly maxLength: number;
  readonly hatchId: string;
  readonly outsides: Outsides;
  readonly images: Images;
}

/**
 * Creates and removes the elements of the shown nodes. Elements that stay are
 * neither re-ordered nor rebuilt, but for the content of those to `redress`,
 * which keep keyboard focus. All text of the application is set as text.
 */
export function joinNodes(
  layer: Layer,
  graph: Graph,
  nodes: readonly SimNode[],
  dress: NodeDress,
  redress: ReadonlySet<NodeId>,
): void {
  const joined = layer
    .selectChildren<SVGGElement, SimNode>('g.sfg-node')
    .data(nodes, ({ id }) => id);
  joined.exit().remove();
  dress.outsides.use(nodes);
  joined
    .filter(({ id }) => redress.has(id))
    .each(function (datum) {
      select(this).selectChildren().remove();
      dressNode(this, nodeOf(graph, datum.id), datum.radius, dress);
    });
  joined
    .enter()
    .append('g')
    .attr('class', 'sfg-node')
    .attr('data-node', ({ id }) => id)
    .attr('role', 'button')
    // Focusable, and left out of the tab order: the graph is one tab stop.
    .attr('tabindex', -1)
    .each(function (datum) {
      dressNode(this, nodeOf(graph, datum.id), datum.radius, dress);
    });
}

/** Puts the shape or picture and the label into the element of a node. */
function dressNode(
  element: SVGGElement,
  node: ModelNode,
  radius: number,
  { maxLength, hatchId, outsides, images }: NodeDress,
): void {
  const { picture } = node;
  // Until it has come the node is drawn as without it.
  const image =
    node.image !== null && images.ready(node.image.src) ? node.image : null;
  const group = select(element)
    .classed('is-square', node.square)
    .classed('is-framed', node.border !== null || image !== null);
  // Under the shape; it widens what the pointer finds on a small node, and near
  // the middle of a picture.
  if (radius < HIT_RADIUS || picture !== null) {
    group.append('circle').attr('class', 'sfg-node-hit').attr('r', HIT_RADIUS);
  }
  if (picture === null) appendOutline(group, node, image, radius, hatchId);
  else {
    const outside = outsides.reference(picture);
    const body = appendPicture(group, picture, radius, outside);
    const paint = (part: FormPart) =>
      paintForms(body, picture, node.color, radius, part);
    if (image === null) paint('all');
    else {
      paint('fills');
      const edge = appendEdge(body, hatchId, (clip) =>
        clip.append('path').attr('d', picture.outer),
      );
      appendImage(body, image, edgeBox(picture), edge);
      paint('lines');
    }
  }
  const bottom = picture === null ? radius : lowest(picture, radius);
  group
    .append('text')
    .attr('class', 'sfg-node-label')
    .attr('y', bottom + LABEL_GAP)
    .attr('dominant-baseline', 'hanging')
    .text(cutLabel(node.label, maxLength));
}

/** The body of a picture with what lies under its forms. */
function appendPicture(
  group: Layer,
  picture: Drawing,
  radius: number,
  outside: string | null,
): Layer {
  const { outer, holes } = picture;
  // One body, so that dimming takes all forms as one.
  const body = group
    .append('g')
    .attr('class', 'sfg-node-body')
    .attr('transform', `scale(${radius})`);
  if (holes) body.append('path').attr('class', 'sfg-node-hit').attr('d', outer);
  // Half of what they are wider than the lines lies under the forms.
  for (const { d, width } of bandsOf(picture, radius)) {
    body
      .append('path')
      .attr('class', 'sfg-node-band')
      .attr('d', d)
      .attr('clip-path', outside)
      .style('stroke-width', `${(width + 2) / radius}px`);
  }
  return body;
}

/** The forms with their lines, or, to put something between, one of the two. */
type FormPart = 'all' | 'fills' | 'lines';

/**
 * The forms of a drawing in their order, in colours of their own, but for those
 * that ask for another, which is null when there is none. `scale` is that of the
 * body.
 */
export function paintForms(
  body: Layer,
  drawing: Drawing,
  color: string | null,
  scale: number,
  part: FormPart,
): void {
  for (const form of drawing.forms) {
    const { d, evenOdd, current } = form;
    const fill = part === 'lines' ? undefined : form.fill;
    const line = part === 'fills' ? undefined : form.line;
    if (part === 'lines' && line === undefined) continue;
    const path = body
      .append('path')
      .attr('class', 'sfg-node-form')
      .attr('d', d)
      .attr('fill-rule', evenOdd ? 'evenodd' : 'nonzero');
    const paint = (name: 'fill' | 'stroke', own: string, asks?: true) => {
      const colour = asks ? (color ?? own) : own;
      path.style(name, colour);
      // The colour without its transparency, through which the band would show.
      // A browser that does not know this keeps the one above.
      // The package's own variable, which such a browser would take unseen, stays.
      if (!/^(#(.{3}|.{6})$|var\()/.test(colour)) {
        path.style(name, `rgb(from ${colour} r g b / 1)`);
      }
    };
    if (fill === undefined) path.style('fill', 'none');
    else paint('fill', fill, current);
    if (line === undefined) continue;
    paint('stroke', line.color, line.current);
    /** The body is scaled, which a fixed length is not to follow. */
    const length = (value: number) => (line.fixed ? value / scale : value);
    path
      .style('stroke-width', `${length(line.width)}px`)
      .style('stroke-linejoin', line.join)
      .style('stroke-linecap', line.cap);
    if (line.dash && dashCount(drawing, form, scale) <= MOST_DASHES) {
      path.style('stroke-dasharray', line.dash.map(length).join(' '));
    }
  }
}

/** The line of a pin round a picture, under the bands, which stay. */
function setPicturePin(
  node: SVGGElement,
  picture: Drawing,
  radius: number,
  present: boolean,
): void {
  const body = select(node).select('.sfg-node-body');
  const pins = body.selectAll('.sfg-node-pin');
  if (!present) {
    pins.remove();
    return;
  }
  if (!pins.empty()) return;
  const outside = body.select('.sfg-node-band').attr('clip-path');
  for (const { d, width } of bandsOf(picture, radius)) {
    body
      .insert('path', '.sfg-node-band')
      .attr('class', 'sfg-node-pin')
      .attr('d', d)
      .attr('clip-path', outside)
      .style('stroke-width', `${(width + 4) / radius}px`);
  }
}

/**
 * What lies outside the pictures with holes, one clip path for each drawing in
 * use. Without it a line round a thin wall would show in the hole behind it.
 */
export class Outsides {
  private readonly defs: Defs;
  private readonly prefix: string;
  private readonly ids = new Map<Drawing, string>();
  private made = 0;

  constructor(defs: Defs, prefix: string) {
    this.defs = defs;
    this.prefix = prefix;
  }

  /** Makes those that the nodes need and takes the others away. */
  use(nodes: readonly SimNode[]): void {
    const wanted = new Set(
      nodes.flatMap(({ picture }) => (picture?.holes ? [picture] : [])),
    );
    for (const [drawing, id] of this.ids) {
      if (wanted.has(drawing)) continue;
      this.defs.select(`#${id}`).remove();
      this.ids.delete(drawing);
    }
    for (const drawing of wanted) {
      if (this.ids.has(drawing)) continue;
      this.made += 1;
      const id = `${this.prefix}-outside-${this.made}`;
      this.ids.set(drawing, id);
      this.defs
        .append('clipPath')
        .attr('id', id)
        .append('path')
        .attr('clip-rule', 'evenodd')
        .attr('d', `M-99 -99H99V99H-99Z${drawing.outer}`);
    }
  }

  /** Null for a drawing without holes. */
  reference(drawing: Drawing): string | null {
    const id = this.ids.get(drawing);
    return id === undefined ? null : `url(#${id})`;
  }
}

/** A circle or square with its pattern. */
function appendOutline(
  group: Layer,
  node: ModelNode,
  image: ModelImage | null,
  radius: number,
  hatchId: string,
): void {
  // One body, so that dimming takes the colour and what lies on it as one.
  const body =
    node.pattern === 'hatch' || node.border !== null || image !== null
      ? group.append('g').attr('class', 'sfg-node-body')
      : group;
  const appendShape = (name: string) =>
    addShape(body, name, node.square, radius, CORNER);
  appendShape('sfg-node-shape').style('fill', () => node.color);
  if (node.pattern === 'hatch') {
    // Set here: a reference in the style sheet would be resolved against it.
    appendShape('sfg-node-hatch').style('fill', `url(#${hatchId})`);
  } else if (node.pattern === 'dot') {
    body.append('circle').attr('class', 'sfg-node-dot').attr('r', 1);
  }
  if (image !== null) {
    const edge = appendEdge(body, hatchId, (clip) =>
      addShape(clip, null, node.square, radius, CORNER),
    );
    appendImage(body, image, [radius, radius], edge);
  }
  if (node.border !== null) {
    appendBorder(body, node.border, node.square, radius, hatchId);
  }
}

/** A circle or square round the middle, the last child or the one before. */
function addShape<Parent extends SVGElement>(
  parent: Selection<Parent, unknown, null, undefined>,
  name: string | null,
  square: boolean,
  half: number,
  corner: number,
  before?: string,
): Selection<SVGElement, unknown, null, undefined> {
  const shape = parent
    .insert<SVGElement>(square ? 'rect' : 'circle', before)
    .attr('class', name);
  if (!square) return shape.attr('r', half);
  return shape
    .attr('x', -half)
    .attr('y', -half)
    .attr('width', 2 * half)
    .attr('height', 2 * half)
    .attr('rx', corner);
}

/** Makes the ids of the edges that cut something differ. */
let edges = 0;

/** What the edge of a node cuts away; returns the reference to it. */
function appendEdge(
  body: Layer,
  hatchId: string,
  shape: (clip: Selection<SVGElement, unknown, null, undefined>) => void,
): string {
  edges += 1;
  const id = `${hatchId}-edge-${edges}`;
  shape(body.append<SVGElement>('clipPath').attr('id', id));
  return `url(#${id})`;
}

/** It fills the box round the edge, and what is too much is cut equally. */
function appendImage(
  body: Layer,
  { src, opacity }: ModelImage,
  [across, down]: readonly [number, number],
  edge: string,
): void {
  body
    .append('image')
    .attr('class', 'sfg-node-image')
    .attr('href', src)
    .attr('x', -across)
    .attr('y', -down)
    .attr('width', 2 * across)
    .attr('height', 2 * down)
    .attr('preserveAspectRatio', 'xMidYMid slice')
    .attr('opacity', opacity)
    .attr('aria-hidden', 'true')
    .attr('clip-path', edge);
}

/** A line whose outer side is the edge of the node. */
function appendBorder(
  body: Layer,
  { color, width: given, dashed }: ModelBorder,
  square: boolean,
  radius: number,
  hatchId: string,
): void {
  // Half the side of a square is less than the size, which bounds the width.
  const width = Math.min(given, radius);
  const half = radius - width / 2;
  const corner = Math.min(half, Math.max(0, CORNER - width / 2));
  let edge: string | null = null;
  if (square && width >= 2 * CORNER) {
    // The middle of the line has sharp corners then, and so would its outside.
    edge = appendEdge(body, hatchId, (clip) =>
      addShape(clip, null, square, radius, CORNER),
    );
  }
  const border = addShape(body, 'sfg-node-border', square, half, corner)
    .attr('clip-path', edge)
    .style('stroke', () => color)
    .style('stroke-width', `${width}px`);
  if (!dashed) return;
  const length = square
    ? 8 * half - (8 - 2 * Math.PI) * corner
    : 2 * Math.PI * half;
  // Stretched alike, so that a whole number of them goes round without a seam.
  const [dash, gap] = [Math.max(4, 3 * width), Math.max(3, 2 * width)];
  const count = Math.max(4, Math.round(length / (dash + gap)));
  const stretch = length / (count * (dash + gap));
  border.style('stroke-dasharray', `${dash * stretch} ${gap * stretch}`);
}

/**
 * The line of a pin round a circle or square with a border or an image, whose own
 * outline would be read as a border. All of it is outside the edge, since a fill
 * can be transparent; the outline of the shape covers the inner half.
 */
function setFramePin(
  node: SVGGElement,
  square: boolean,
  radius: number,
  present: boolean,
): void {
  const body: Layer = select(node).select<SVGGElement>('.sfg-node-body');
  const pin = body.select('.sfg-node-pin');
  if (!present) pin.remove();
  else if (pin.empty()) {
    addShape(
      body,
      'sfg-node-pin',
      square,
      radius + 1,
      CORNER + 1,
      '.sfg-node-shape',
    ).style('stroke-width', '2px');
  }
}

/** The arrowheads of one graph: one for each head and colour in use. */
export class Arrowheads {
  private readonly defs: Defs;
  private readonly prefix: string;
  /** By head and colour. */
  private readonly ids = new Map<string, string>();
  private made = 0;

  constructor(defs: Defs, prefix: string) {
    this.defs = defs;
    this.prefix = prefix;
  }

  /** Makes the heads that the links need and takes the others away. */
  use(links: readonly ModelLink[]): void {
    const wanted = new Map(links.map((link) => [keyOf(link), link]));
    for (const [key, id] of this.ids) {
      if (wanted.has(key)) continue;
      this.defs.select(`#${id}`).remove();
      this.ids.delete(key);
    }
    for (const [key, link] of wanted) {
      if (this.ids.has(key)) continue;
      this.made += 1;
      const id = `${this.prefix}-arrow-${this.made}`;
      this.ids.set(key, id);
      if (link.open) appendOpenArrow(this.defs, id, link.color);
      else appendArrow(this.defs, id, link.color);
    }
  }

  reference(link: ModelLink): string {
    return `url(#${this.ids.get(keyOf(link)) ?? ''})`;
  }
}

function keyOf({ open, color }: ModelLink): string {
  return `${open ? 'open' : 'filled'} ${color ?? ''}`;
}

/** Lines at 45 degrees, which are drawn over the colour of a node. */
export function appendHatch(defs: Defs, id: string): void {
  defs
    .append('pattern')
    .attr('id', id)
    .attr('patternUnits', 'userSpaceOnUse')
    .attr('width', 4)
    .attr('height', 4)
    .attr('patternTransform', 'rotate(45)')
    .append('line')
    .attr('class', 'sfg-hatch-line')
    .attr('x1', 1)
    .attr('y1', 0)
    .attr('x2', 1)
    .attr('y2', 4);
}

/** A 7 px arrowhead with its tip at the end of the path. */
function appendArrow(defs: Defs, id: string, color: string | null): void {
  defs
    .append('marker')
    .attr('id', id)
    .attr('markerUnits', 'userSpaceOnUse')
    .attr('markerWidth', 7)
    .attr('markerHeight', 7)
    .attr('refX', 7)
    .attr('refY', 3.5)
    .attr('orient', 'auto')
    .append('path')
    .attr('class', 'sfg-arrow')
    .style('fill', () => color)
    .attr('d', 'M0,0L7,3.5L0,7Z');
}

/** The open head: two strokes, its tip at the end of the path. */
function appendOpenArrow(defs: Defs, id: string, color: string | null): void {
  defs
    .append('marker')
    .attr('id', id)
    .attr('markerUnits', 'userSpaceOnUse')
    .attr('markerWidth', 8)
    .attr('markerHeight', 8)
    .attr('refX', 7)
    .attr('refY', 4)
    .attr('orient', 'auto')
    .append('path')
    .attr('class', 'sfg-arrow-open')
    .style('stroke', () => color)
    .attr('d', 'M1,1L7,4L1,7');
}

/** The width in px in which the pointer finds a link, never close to its line. */
function hitWidth({ dashed, width }: ModelLink): number {
  return Math.max(dashed ? 8 : 10, width + 4);
}

/**
 * Creates and removes a path per link and a wider one that takes the pointer.
 * Of those that stay only the ones to `redress` get their look anew.
 */
export function joinLinks(
  layer: Layer,
  links: readonly ModelLink[],
  heads: Arrowheads,
  redress: ReadonlySet<LinkId>,
): void {
  heads.use(links);
  const join = (name: string) => {
    const joined = layer
      .selectChildren<SVGPathElement, ModelLink>(`path.${name}`)
      .data(links, ({ id }) => id);
    joined.exit().remove();
    const again = joined.filter(({ id }) => redress.has(id));
    return joined.enter().append('path').attr('class', name).merge(again);
  };
  join('sfg-link')
    .style('stroke', ({ color }) => color)
    .style('stroke-width', ({ width }) => (width === 1 ? null : `${width}px`))
    .style('stroke-dasharray', ({ dashed }) => (dashed ? '6 4' : null))
    .attr('marker-end', (link) => heads.reference(link));
  join('sfg-link-hit').style('stroke-width', (link) => `${hitWidth(link)}px`);
}

/**
 * Creates and removes the names along the links: those that always show, and the
 * others while the switch for link names is on. They are kept after the paths,
 * so that no later path is drawn over them.
 */
export function joinLinkLabels(
  layer: Layer,
  links: readonly ModelLink[],
  all: boolean,
  maxLength: number,
  redress: ReadonlySet<LinkId> = NONE,
): void {
  const joined = layer
    .selectChildren<SVGTextElement, ModelLink>('text.sfg-link-label')
    .data(
      links.filter(({ name, always }) => name !== null && (all || always)),
      ({ id }) => id,
    );
  joined.exit().remove();
  joined
    .enter()
    .append('text')
    .attr('class', 'sfg-link-label')
    .attr('dominant-baseline', 'central')
    .merge(joined.filter(({ id }) => redress.has(id)))
    .classed('is-always', ({ always }) => always)
    .classed('is-italic', ({ italic }) => italic)
    .text(({ name }) => cutLabel(name ?? '', maxLength));
  layer.selectChildren('text.sfg-link-label').raise();
}

/**
 * Marks the names that always show, and the marks of links, that touch a marked
 * node: the zoom does not hide those.
 */
export function markLinkNames(layer: Layer, marked: ReadonlySet<NodeId>): void {
  layer
    .selectChildren<SVGElement, ModelLink>(
      'text.sfg-link-label.is-always, g.sfg-link-mark',
    )
    .classed(
      'is-near',
      ({ source, target }) => marked.has(source) || marked.has(target),
    );
}

/** What the view state says about the shown nodes. */
export interface NodeMarks {
  readonly selected: ReadonlySet<NodeId>;
  readonly highlight: NodeId | null;
  readonly focusRoot: NodeId | null;
  readonly pins: ReadonlySet<NodeId>;
  /** What a pinned node is called after its name. */
  readonly pinnedSpoken: string;
  /** The menu keys and a right-click open a menu. */
  readonly hasMenu: boolean;
}

/** Marks the nodes and names them for assistive technology. */
export function markNodes(
  layer: Layer,
  graph: Graph,
  { selected, highlight, focusRoot, pins, pinnedSpoken, hasMenu }: NodeMarks,
): void {
  layer
    .selectChildren<SVGGElement, SimNode>('g.sfg-node')
    .classed('is-selected', ({ id }) => selected.has(id))
    .classed('is-highlighted', ({ id }) => id === highlight)
    .classed('is-focus-root', ({ id }) => id === focusRoot)
    .classed('is-pinned', ({ id }) => pins.has(id))
    .attr('aria-haspopup', hasMenu ? 'menu' : null)
    .attr('aria-label', ({ id }) => {
      const node = nodeOf(graph, id);
      return [
        node.label,
        node.spoken ?? node.caption ?? '',
        pins.has(id) ? pinnedSpoken : '',
      ]
        .filter((part) => part !== '')
        .join(', ');
    })
    .each(function ({ id, radius, picture }) {
      if (picture !== null) setPicturePin(this, picture, radius, pins.has(id));
      else if (this.classList.contains('is-framed')) {
        setFramePin(this, nodeOf(graph, id).square, radius, pins.has(id));
      }
      setRing(this, 'sfg-ring-selected', SELECTED_RING, selected.has(id));
      setRing(this, 'sfg-ring-highlighted', HIGHLIGHT_RING, id === highlight);
    });
}

/** Shown by the style sheet only while the node's focus is from the keyboard. */
export function setKeyboardRing(node: SVGGElement, present: boolean): void {
  setRing(node, 'sfg-ring-keyboard', KEYBOARD_RING, present);
}

/**
 * A ring is in the document only while it applies. It follows the node's shape,
 * since a circle would cross the corners of a large square.
 */
function setRing(
  node: SVGGElement,
  name: string,
  distance: number,
  present: boolean,
): void {
  const group = select<SVGGElement, SimNode>(node);
  const ring = group.select(`.${name}`);
  if (!present) {
    ring.remove();
    return;
  }
  if (!ring.empty()) return;
  const { radius, picture, overhang } = group.datum();
  if (picture !== null && radius + overhang <= LARGEST_RINGED) {
    group
      .append('path')
      .attr('class', `sfg-ring ${name}`)
      .attr('d', ringPath(picture, radius, distance));
    return;
  }
  const half = radius + overhang + distance;
  const added = node.classList.contains('is-square')
    ? group
        .append('rect')
        .attr('x', -half)
        .attr('y', -half)
        .attr('width', 2 * half)
        .attr('height', 2 * half)
        .attr('rx', CORNER + distance)
    : group.append('circle').attr('r', half);
  added.attr('class', `sfg-ring ${name}`);
}

const outlines =
  (graph: Graph, position: (id: NodeId) => SimNode) =>
  (id: NodeId): NodeOutline => {
    const { x, y, radius, picture } = position(id);
    return { x, y, radius, picture, square: nodeOf(graph, id).square };
  };

/** The middle of a line or curve or the far end of a loop, and its angle. */
export function linkMiddles(
  graph: Graph,
  position: (id: NodeId) => SimNode,
): (link: ModelLink) => LabelPlace {
  const outline = outlines(graph, position);
  return ({ source, target, bend }) =>
    source === target
      ? loopLabelPlace(outline(source), bend.index, bend.count)
      : linkLabelPlace(outline(source), outline(target), bend);
}

/** Puts every element where the layout has its nodes. */
export function placeMarks(
  nodeLayer: Layer,
  linkLayer: Layer,
  graph: Graph,
  position: (id: NodeId) => SimNode,
  /** How far under the middle of a link its name stands beside a mark. */
  below: (mark: ModelMark) => number,
): void {
  const outline = outlines(graph, position);
  const middle = linkMiddles(graph, position);
  nodeLayer
    .selectChildren<SVGGElement, SimNode>('g.sfg-node')
    .attr('transform', ({ x, y }) => `translate(${x},${y})`);
  linkLayer
    .selectChildren<SVGPathElement, ModelLink>('path')
    .attr('d', ({ source, target, bend }) =>
      source === target
        ? loopPath(outline(source), bend.index, bend.count)
        : linkPath(outline(source), outline(target), bend),
    );
  linkLayer
    .selectChildren<SVGTextElement, ModelLink>('text.sfg-link-label')
    .attr('transform', (link) => {
      const { x, y, angle } = middle(link);
      return link.mark === null
        ? `translate(${x},${y}) rotate(${angle})`
        : `translate(${x},${y + below(link.mark)})`;
    });
}
