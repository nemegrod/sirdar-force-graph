/** A form in the plane, by the loops that run round it. */
export interface PlaneForm {
  /** x and y of each point, one after the other. The last joins the first. */
  readonly loops: readonly (readonly number[])[];
  readonly evenOdd: boolean;
}

/** A piece of a strip, from side to side. */
export interface Span {
  /** The place of the form that lies on top; -1: nothing is filled. */
  readonly form: number;
  /** x at the left and right above, then at the left and right below. */
  readonly x: readonly [number, number, number, number];
}

/** Coordinates in steps of the grid; `origin` and `step` lead back. */
export interface Sweep {
  readonly origin: readonly [number, number];
  readonly step: number;
  /** The y of each line, downwards. */
  readonly lines: readonly number[];
  /** Strip i lies between the lines i and i + 1. */
  readonly strips: readonly (readonly Span[])[];
  /** For each form whether it fills something, be it covered by another. */
  readonly fills: readonly boolean[];
}

/** From x and y to x and y. */
export type Segment = readonly [number, number, number, number];

/** What a sweep may do before it begins again on a coarser grid. */
const MOST_WORK = 2_000_000;
/** Taking in an edge costs about as much as comparing this many pairs. */
const EDGE_WORK = 20;

/** The loops of a path text of absolute M, L, C and Z, without its curves. */
export function flatten(d: string, tolerance: number): number[][] {
  const loops: number[][] = [];
  let loop: number[] = [];
  for (const [, letter, rest = ''] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = (
      rest.match(/[^ ,]+/g) ?? []
    ).map(Number);
    if (letter === 'M') loops.push((loop = []));
    if (letter !== 'C') {
      loop.push(x1, y1);
      continue;
    }
    const x0 = loop.at(-2) ?? 0;
    const y0 = loop.at(-1) ?? 0;
    const bend = Math.max(
      Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2),
      Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3),
    );
    const pieces = Math.min(
      64,
      Math.max(1, Math.ceil(Math.sqrt((0.75 * bend) / tolerance))),
    );
    for (let i = 1; i < pieces; i += 1) {
      const t = i / pieces;
      const u = 1 - t;
      const along = (a: number, b: number, c: number, d: number) =>
        u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
      loop.push(along(x0, x1, x2, x3), along(y0, y1, y2, y3));
    }
    loop.push(x3, y3);
  }
  return loops;
}

/** The straight pieces of a path text, as `flatten` makes them. */
export function piecesOf(d: string, tolerance: number): Segment[] {
  return d.split(/(?=M)/).flatMap((subpath) => {
    const loop = flatten(subpath, tolerance)[0] ?? [];
    const pieces: Segment[] = [];
    for (let i = 0; i + 3 < loop.length; i += 2) {
      pieces.push([loop[i]!, loop[i + 1]!, loop[i + 2]!, loop[i + 3]!]);
    }
    if (subpath.includes('Z')) {
      pieces.push([loop.at(-2)!, loop.at(-1)!, loop[0]!, loop[1]!]);
    }
    return pieces;
  });
}

/**
 * A loop round a piece, `half` away from it on every side. All loops turn the
 * same way, so that by the nonzero rule those that overlap are one area.
 */
export function ribbon([x1, y1, x2, y2]: Segment, half: number): number[] {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [dx, dy] =
    length > 0
      ? [((x2 - x1) / length) * half, ((y2 - y1) / length) * half]
      : [half, 0];
  return [
    ...[x1 - dx - dy, y1 - dy + dx, x2 + dx - dy, y2 + dy + dx],
    ...[x2 + dx + dy, y2 + dy - dx, x1 - dx + dy, y1 - dy - dx],
  ];
}

/** The middle of the upright box round the loops, and half its longer side. */
export function boxOf(loops: Iterable<readonly number[]>): {
  readonly middle: readonly [number, number];
  readonly half: number;
} {
  const least: [number, number] = [Infinity, Infinity];
  const most: [number, number] = [-Infinity, -Infinity];
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i += 1) {
      const axis = i % 2 === 0 ? 0 : 1;
      least[axis] = Math.min(least[axis], loop[i]!);
      most[axis] = Math.max(most[axis], loop[i]!);
    }
  }
  return {
    middle: [(least[0] + most[0]) / 2, (least[1] + most[1]) / 2],
    half: Math.max(most[0] - least[0], most[1] - least[1]) / 2,
  };
}

/**
 * Cuts the plane into strips in which no edge begins, ends or crosses another,
 * and says for each piece of a strip which form lies on top. The grid has
 * `steps` for half the box round all points, or fewer when the forms are so
 * crowded that the work would have no bound.
 */
export function sweep(forms: readonly PlaneForm[], steps: number): Sweep {
  const { middle: origin, half } = boxOf(forms.flatMap(({ loops }) => loops));
  if (half > 0) {
    for (let grid = steps; ; grid = Math.ceil(grid / 2)) {
      const step = half / grid;
      // On the last grid there are nine points, so that little is left to do.
      const most = grid > 1 ? MOST_WORK : Infinity;
      const found = sweepOn(forms, origin, step, most);
      if (found !== null) return { origin, step, ...found };
    }
  }
  return { origin, step: 0, lines: [], strips: [], fills: [] };
}

/** An edge that is not level, from its upper to its lower end. */
interface Edge {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly place: number;
  /** In turn a form that has the edge, and its turns round what is right of it. */
  readonly turns: number[];
  /** x in the middle of the strip in hand. */
  x: number;
}

const xAt = ({ x1, y1, x2, y2 }: Edge, y: number) =>
  x1 + ((x2 - x1) * (y - y1)) / (y2 - y1);

/** Null when it would take more than `most` work. */
function sweepOn(
  forms: readonly PlaneForm[],
  [originX, originY]: Sweep['origin'],
  step: number,
  most: number,
): Pick<Sweep, 'lines' | 'strips' | 'fills'> | null {
  let work = 0;

  // Edges that lie on one another are one, which bounds their number.
  const known = new Map<string, Edge>();
  const levels = new Set<number>();
  for (const [form, { loops }] of forms.entries()) {
    for (const loop of loops) {
      const gridX = (i: number) => Math.round((loop[i]! - originX) / step);
      const gridY = (i: number) => Math.round((loop[i + 1]! - originY) / step);
      let fromX = gridX(loop.length - 2);
      let fromY = gridY(loop.length - 2);
      for (let i = 0; i < loop.length; i += 2) {
        const x = gridX(i);
        const y = gridY(i);
        if (y !== fromY) {
          work += EDGE_WORK;
          if (work > most) return null;
          const down = y > fromY;
          const [x1, y1, x2, y2] = down
            ? [fromX, fromY, x, y]
            : [x, y, fromX, fromY];
          const key = `${x1},${y1},${x2},${y2}`;
          let edge = known.get(key);
          if (edge === undefined) {
            edge = { x1, y1, x2, y2, place: known.size, turns: [], x: 0 };
            known.set(key, edge);
            levels.add(y1).add(y2);
          }
          const { turns } = edge;
          const turn = down ? 1 : -1;
          if (turns.at(-2) === form) turns[turns.length - 1]! += turn;
          else turns.push(form, turn);
        }
        fromX = x;
        fromY = y;
      }
    }
  }

  const edges = [...known.values()].sort((a, b) => a.y1 - b.y1);
  let active: Edge[] = [];
  for (const edge of edges) {
    const top = edge.y1;
    active = active.filter(({ y2 }) => y2 > top);
    work += active.length;
    if (work > most) return null;
    for (const other of active) {
      const bottom = Math.min(edge.y2, other.y2);
      const above = xAt(edge, top) - xAt(other, top);
      const below = xAt(edge, bottom) - xAt(other, bottom);
      if (above * below < 0) {
        levels.add(
          Math.round(top + ((bottom - top) * above) / (above - below)),
        );
      }
    }
    active.push(edge);
  }

  const lines = [...levels].sort((a, b) => a - b);
  const lineAt = new Map(lines.map((y, i) => [y, i]));
  for (const { y1, y2, turns } of edges) {
    work += ((lineAt.get(y2)! - lineAt.get(y1)!) * turns.length) / 2;
  }

  const strips: Span[][] = [];
  const winding = forms.map(() => 0);
  const filled = forms.map(() => false);
  const fills = forms.map(() => false);
  /** Where a form that is filled began, above and below. */
  const begun = forms.map((): readonly [number, number] => [0, 0]);
  active = [];
  let next = 0;
  for (let i = 0; i + 1 < lines.length; i += 1) {
    if (work > most) return null;
    const top = lines[i]!;
    const bottom = lines[i + 1]!;
    active = active.filter(({ y2 }) => y2 > top);
    while (edges[next]?.y1 === top) active.push(edges[next++]!);
    for (const edge of active) edge.x = xAt(edge, (top + bottom) / 2);
    active.sort((a, b) => a.x - b.x || a.place - b.place);

    const spans: { form: number; x: [number, number, number, number] }[] = [];
    let form = -1;
    let left = -Infinity;
    let leftBelow = -Infinity;
    for (const edge of active) {
      // A crossing is only as exact as the grid: never behind the one before.
      const x = Math.max(left, Math.round(xAt(edge, top)));
      const below = Math.max(leftBelow, Math.round(xAt(edge, bottom)));
      if (x > left || below > leftBelow) {
        const last = spans.at(-1);
        if (last?.form === form) {
          last.x[1] = x;
          last.x[3] = below;
        } else if (last !== undefined || form >= 0) {
          spans.push({ form, x: [left, x, leftBelow, below] });
        }
      }
      left = x;
      leftBelow = below;

      const { turns } = edge;
      for (let j = 0; j < turns.length; j += 2) {
        const at = turns[j]!;
        const now = (winding[at]! += turns[j + 1]!);
        const is = forms[at]!.evenOdd ? now % 2 !== 0 : now !== 0;
        if (is === filled[at]) continue;
        filled[at] = is;
        if (is) {
          begun[at] = [x, below];
          form = Math.max(form, at);
        } else if (x > begun[at]![0] || below > begun[at]![1]) {
          fills[at] = true;
        }
      }
      for (; form >= 0 && !filled[form]; form -= 1) work += 1;
    }
    if (spans.at(-1)?.form === -1) spans.pop();
    strips.push(spans);
  }
  return { lines, strips, fills };
}

/**
 * For each span whether it is filled or shut off from outside. A way out that
 * is only a point is none.
 */
export function inside({
  strips,
}: Pick<Sweep, 'strips'>): readonly (readonly boolean[])[] {
  // Gaps that are joined have one root; that of the outside is 0.
  const joined = [0];
  const rootOf = (gap: number) => {
    let at = gap;
    while (joined[at] !== at) at = joined[at] = joined[joined[at]!]!;
    return at;
  };
  // The outside of each strip is a gap at either end, and that above and below
  // all strips is one without spans.
  const gaps = [[], ...strips, []].map((spans: readonly Span[]) => {
    const [left, , leftBelow] = spans[0]?.x ?? [Infinity, 0, Infinity];
    const [, right, , rightBelow] = spans.at(-1)?.x ?? [
      0,
      Infinity,
      0,
      Infinity,
    ];
    return [
      { x: [-Infinity, left, -Infinity, leftBelow], gap: 0 },
      ...spans
        .filter(({ form }) => form < 0)
        .map(({ x }) => ({ x, gap: joined.push(joined.length) - 1 })),
      { x: [right, Infinity, rightBelow, Infinity], gap: 0 },
    ];
  });
  for (let line = 0; line <= strips.length; line += 1) {
    const above = gaps[line]!;
    const below = gaps[line + 1]!;
    for (let i = 0, j = 0; i < above.length && j < below.length;) {
      const { x, gap } = above[i]!;
      const { x: xBelow, gap: gapBelow } = below[j]!;
      if (Math.max(x[2]!, xBelow[0]!) < Math.min(x[3]!, xBelow[1]!)) {
        const [a, b] = [rootOf(gap), rootOf(gapBelow)];
        joined[Math.max(a, b)] = Math.min(a, b);
      }
      if (x[3]! < xBelow[1]!) i += 1;
      else j += 1;
    }
  }
  return strips.map((spans, strip) => {
    let next = 0;
    return spans.map(
      ({ form }) => form >= 0 || rootOf(gaps[strip + 1]![++next]!.gap) !== 0,
    );
  });
}

/**
 * The border of the spans that are members, seen with y downwards: each segment
 * has them on its left. As many begin in a point as end there.
 */
export function boundary(
  { lines, strips }: Pick<Sweep, 'lines' | 'strips'>,
  member: (strip: number, span: number) => boolean,
): Segment[] {
  const segments: Segment[] = [];
  let above: [number, number, number, number][] = [];
  lines.forEach((y, strip) => {
    const runs: typeof above = [];
    let last: (typeof above)[number] | undefined;
    (strips[strip] ?? []).forEach(({ x }, span) => {
      if (!member(strip, span)) {
        last = undefined;
      } else if (last === undefined) {
        runs.push((last = [...x]));
      } else {
        last[1] = x[1];
        last[3] = x[3];
      }
    });

    // Level pieces: where only one of the two strips is a member.
    const changes = [
      ...above.flatMap(([, , from, to]) => [
        [from, 1] as const,
        [to, -1] as const,
      ]),
      ...runs.flatMap(([from, to]) => [[from, -1] as const, [to, 1] as const]),
    ].sort(([a], [b]) => a - b);
    let side = 0;
    let from = 0;
    for (const [to, change] of changes) {
      if (to > from && side !== 0) {
        segments.push(side > 0 ? [from, y, to, y] : [to, y, from, y]);
      }
      side += change;
      from = to;
    }

    const next = lines[strip + 1];
    if (next !== undefined) {
      for (const [left, right, leftBelow, rightBelow] of runs) {
        segments.push([left, y, leftBelow, next], [rightBelow, next, right, y]);
      }
    }
    above = runs;
  });
  return segments;
}

/** The loops of a border, without the points that a straight run passes. */
export function loopsOf(segments: readonly Segment[]): number[][] {
  const waiting = new Map<string, Segment[]>();
  for (const segment of segments) {
    const start = `${segment[0]},${segment[1]}`;
    waiting.set(start, waiting.get(start) ?? []);
    waiting.get(start)!.push(segment);
  }
  const loops: number[][] = [];
  for (const [start, first] of waiting) {
    while (first.length > 0) {
      const loop: number[] = [];
      let at = start;
      do {
        const segment = waiting.get(at)?.pop();
        if (segment === undefined) break;
        loop.push(segment[0], segment[1]);
        at = `${segment[2]},${segment[3]}`;
      } while (at !== start);
      const straight = straightened(loop);
      // With fewer than three points it is a sliver of the rounding.
      if (straight.length > 4) loops.push(straight);
    }
  }
  return loops;
}

/**
 * Leaves out each point that is within a step of the line past it: the rounding
 * moves the points of a slanted edge by up to half a step.
 */
function straightened(loop: readonly number[]): number[] {
  // The uppermost point, the left one of several, is a corner for certain.
  let start = 0;
  for (let i = 2; i < loop.length; i += 2) {
    const lower = loop[i + 1]! - loop[start + 1]!;
    if (lower < 0 || (lower === 0 && loop[i]! < loop[start]!)) start = i;
  }
  const corners: number[] = [];
  let cornerX = loop[start]!;
  let cornerY = loop[start + 1]!;
  corners.push(cornerX, cornerY);
  let [lastX, lastY] = [cornerX, cornerY];
  /** The first direction from the corner, from which the others are turned. */
  let ahead = 0;
  /** Between these turns a line passes all points since the corner. */
  let [least, most] = [0, 0];
  let far = Infinity;
  for (let i = 2; i <= loop.length; i += 2) {
    const at = (start + i) % loop.length;
    const [x, y] = [loop[at]!, loop[at + 1]!];
    const direction = Math.atan2(y - cornerY, x - cornerX);
    let length = Math.hypot(x - cornerX, y - cornerY);
    // From half a turn back to half a turn on.
    let turn = direction - ahead;
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    if (length < far - 1 || turn < least || turn > most) {
      if (i > 2) {
        [cornerX, cornerY] = [lastX, lastY];
        corners.push(cornerX, cornerY);
      }
      ahead = Math.atan2(y - cornerY, x - cornerX);
      length = Math.hypot(x - cornerX, y - cornerY);
      [turn, least, most, far] = [0, -Infinity, Infinity, 0];
    }
    const play = Math.asin(1 / Math.max(1, length));
    least = Math.max(least, turn - play);
    most = Math.min(most, turn + play);
    far = Math.max(far, length);
    [lastX, lastY] = [x, y];
  }
  return corners;
}
