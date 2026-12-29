/*
 * The labels and rings of the 3D graph: an SVG over the canvas, one unit per CSS
 * px, placed by the projection of the picture. It takes no pointer. Elements
 * that stay are moved, not rebuilt; all text is set as text.
 */
import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import { cutLabel } from '../core/cut-label.js';
import type { LinkId, NodeId } from '../core/data/graph.js';
import {
  HIGHLIGHT_RING,
  LABEL_GAP,
  SELECTED_RING,
} from '../core/stage/marks.js';

/** A drawn node, as the picture has it. */
export interface OverlayNode {
  readonly id: NodeId;
  /** Uncut. */
  readonly label: string;
  /** Its projected middle, in px of the stage. */
  readonly x: number;
  readonly y: number;
  /** The distance along the view. */
  readonly depth: number;
  /** The projected radius of the sphere that holds it, in px. */
  readonly outline: number;
}

/** The name of a link and where it stands, in px of the stage. */
export interface OverlayName {
  readonly id: LinkId;
  /** Uncut. */
  readonly text: string;
  readonly italic: boolean;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

export interface OverlayScene {
  /** The drawn nodes only: what is beyond the near limit has no mark. */
  readonly nodes: readonly OverlayNode[];
  readonly selected: ReadonlySet<NodeId>;
  readonly highlight: NodeId | null;
  readonly hovered: NodeId | null;
  readonly focusRoot: NodeId | null;
  /** The names that always show, and the others while they are switched on. */
  readonly names: readonly OverlayName[];
  /** The switch "Node labels". */
  readonly nodeLabels: boolean;
  /** The characters after which a text is cut. */
  readonly maxLength: number;
  /** The highlighted node is shown: what belongs to the others is faded. */
  readonly dimming: boolean;
}

export interface Overlay {
  draw(scene: OverlayScene): void;
  /** Texts may be others than before: the next drawing writes them anew. */
  redress(): void;
}

interface Ring {
  readonly kind: 'is-selected' | 'is-highlighted';
  readonly node: OverlayNode;
  readonly gap: number;
}

type Layer = Selection<SVGGElement, unknown, null, undefined>;

export function createOverlay(host: Element): Overlay {
  /** Whether the elements that stay get their texts again. */
  let anew = false;
  const svg = select(host)
    .append('svg')
    .attr('class', 'sfg-overlay')
    .attr('aria-hidden', 'true');
  const layer = (name: string): Layer => svg.append('g').attr('class', name);
  // In the order of drawing.
  const rings = layer('sfg-overlay-rings');
  const names = layer('sfg-overlay-names');
  const labels = layer('sfg-overlay-labels');
  const marked = layer('sfg-overlay-marked');

  const drawRings = (data: readonly Ring[]) => {
    const joined = rings
      .selectChildren<SVGCircleElement, Ring>('circle')
      .data(data, ({ kind, node }) => `${kind} ${node.id}`);
    joined.exit().remove();
    joined
      .enter()
      .append('circle')
      .attr('class', ({ kind }) => `sfg-overlay-ring ${kind}`)
      .merge(joined)
      .attr('r', ({ node, gap }) => node.outline + gap)
      .attr('transform', ({ node }) => `translate(${node.x},${node.y})`);
  };

  const drawNames = ({ names: data, dimming, maxLength }: OverlayScene) => {
    const joined = names
      .selectChildren<SVGTextElement, OverlayName>('text')
      .data(
        // The farther first, as the labels of nodes.
        [...data].sort((a, b) => b.depth - a.depth),
        ({ id }) => id,
      );
    joined.exit().remove();
    joined
      .enter()
      .append('text')
      .attr('class', 'sfg-overlay-name')
      .attr('dominant-baseline', 'central')
      .merge(anew ? joined : joined.filter(() => false))
      .classed('is-italic', ({ italic }) => italic)
      .text(({ text }) => cutLabel(text, maxLength))
      .merge(joined)
      .order()
      .classed('is-dimmed', dimming)
      .attr('transform', ({ x, y }) => `translate(${x},${y})`);
  };

  const drawLabels = (
    target: Layer,
    data: readonly OverlayNode[],
    { highlight, dimming, maxLength }: OverlayScene,
  ) => {
    const joined = target
      .selectChildren<SVGTextElement, OverlayNode>('text')
      .data(data, ({ id }) => id);
    joined.exit().remove();
    joined
      .enter()
      .append('text')
      .attr('class', 'sfg-overlay-label')
      .attr('dominant-baseline', 'hanging')
      .merge(anew ? joined : joined.filter(() => false))
      .text(({ label }) => cutLabel(label, maxLength))
      .merge(joined)
      // Moves only the elements that are out of place: the nearer come later.
      .order()
      .classed('is-highlighted', ({ id }) => id === highlight)
      .classed('is-dimmed', ({ id }) => dimming && id !== highlight)
      .attr(
        'transform',
        ({ x, y, outline }) => `translate(${x},${y + outline + LABEL_GAP})`,
      );
  };

  return {
    draw(scene) {
      const { nodes, selected, highlight, hovered, focusRoot } = scene;
      const ring = (
        kind: Ring['kind'],
        gap: number,
        isRinged: (id: NodeId) => boolean,
      ): Ring[] =>
        nodes
          .filter(({ id }) => isRinged(id))
          .map((node) => ({ kind, node, gap }));
      drawRings([
        ...ring('is-selected', SELECTED_RING, (id) => selected.has(id)),
        ...ring('is-highlighted', HIGHLIGHT_RING, (id) => id === highlight),
      ]);

      drawNames(scene);

      // The farther first, so that a nearer label lies over it.
      const farFirst = [...nodes].sort((a, b) => b.depth - a.depth);
      const isMarked = ({ id }: OverlayNode) =>
        selected.has(id) || id === highlight || id === hovered;
      drawLabels(
        labels,
        farFirst.filter(
          (node) =>
            !isMarked(node) && (scene.nodeLabels || node.id === focusRoot),
        ),
        scene,
      );
      drawLabels(marked, farFirst.filter(isMarked), scene);
      anew = false;
    },

    redress() {
      anew = true;
    },
  };
}
