import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import { cutLabel } from '../cut-label.js';
import type { Drawing } from '../data/forms.js';
import type { LinkId, ModelLink, ModelMark } from '../data/graph.js';
import type { Point } from '../view/types.js';
import { bandsOf, edgeBox } from './contour.js';
import { paintForms } from './marks.js';

type Layer = Selection<SVGGElement, unknown, null, undefined>;

/** The longer side of the box round a shape, in px at 100 % zoom. */
const LONGER_SIDE = 10;
/** The room between a shape and the text beside it. */
const TEXT_GAP = 4;
/** The room between a mark and the name of the link under it. */
const NAME_GAP = 2;
/** The colour of a link that gives none, as the style sheet has it. */
const LINK_COLOUR = 'var(--sfgi-link)';

/** A shape in a mark: its scale, and half its width and height in px. */
interface Box {
  readonly scale: number;
  readonly across: number;
  readonly down: number;
}

const boxes = new WeakMap<Drawing, Box>();

/** Asked at each step of the layout, and so worked out once. */
function boxOf(picture: Drawing): Box {
  let box = boxes.get(picture);
  if (box === undefined) {
    const [across, down] = edgeBox(picture);
    const scale = LONGER_SIDE / 2 / (Math.max(across, down) || 1);
    box = { scale, across: across * scale, down: down * scale };
    boxes.set(picture, box);
  }
  return box;
}

/**
 * Creates and removes the marks of the links, over all lines and names. Of those
 * that stay only the ones to `redress` are drawn anew.
 */
export function joinLinkMarks(
  layer: Layer,
  links: readonly ModelLink[],
  maxLength: number,
  redress: ReadonlySet<LinkId>,
): void {
  const marked = links.filter(({ mark }) => mark !== null);
  if (marked.length === 0 && layer.select('.sfg-link-mark').empty()) return;
  const joined = layer
    .selectChildren<SVGGElement, ModelLink>('g.sfg-link-mark')
    .data(marked, ({ id }) => id);
  joined.exit().remove();
  const again = joined.filter(({ id }) => redress.has(id));
  again.selectChildren().remove();
  joined
    .enter()
    .append('g')
    .attr('class', 'sfg-link-mark')
    .merge(again)
    .each(function ({ mark, color }) {
      if (mark !== null) dressMark(select(this), mark, color, maxLength);
    });
  layer.selectChildren('g.sfg-link-mark').raise();
}

function dressMark(
  group: Layer,
  { picture, text }: ModelMark,
  color: string | null,
  maxLength: number,
): void {
  let start = 0;
  if (picture !== null) {
    const { scale, across } = boxOf(picture);
    const scaled = `scale(${scale})`;
    // Under the shape and 2 px round it, so that no line crosses an empty box.
    for (const { d, width } of bandsOf(picture, scale)) {
      group
        .append('path')
        .attr('class', 'sfg-mark-plate')
        .attr('d', d)
        .attr('transform', scaled)
        .style('stroke-width', `${(width + 4) / scale}px`);
    }
    const body = group.append('g').attr('transform', scaled);
    paintForms(body, picture, color ?? LINK_COLOUR, scale, 'all');
    start = across + TEXT_GAP;
  }
  if (text === null) return;
  group
    .append('text')
    .attr('class', 'sfg-mark-text')
    .classed('is-alone', picture === null)
    .attr('x', start)
    .attr('dominant-baseline', 'central')
    .text(cutLabel(text, maxLength));
}

/** Puts the marks at the middles of their links, upright. */
export function placeLinkMarks(
  layer: Layer,
  middle: (link: ModelLink) => Point,
): void {
  // They are the last in the layer. The many links without one are not gone
  // through, since this is done at each step of the layout.
  let last = layer.node()?.lastElementChild ?? null;
  while (last?.classList.contains('sfg-link-mark')) {
    const mark = select<Element, ModelLink>(last);
    const { x, y } = middle(mark.datum());
    mark.attr('transform', `translate(${x},${y})`);
    last = last.previousElementSibling;
  }
}

/**
 * How far the middle of a name stands under the middle of a link with a mark. It
 * is the same when the zoom hides the text of the mark, so that nothing jumps.
 */
export function nameBelow(
  { picture, text }: ModelMark,
  fontSize: number,
): number {
  const down = Math.max(
    picture === null ? 0 : boxOf(picture).down,
    text === null ? 0 : fontSize / 2,
  );
  return down + NAME_GAP + fontSize / 2;
}
