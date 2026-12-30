/** a to f of the matrix, as in SVG. */
export type Matrix = readonly [number, number, number, number, number, number];

/** Beyond it a number counts as not finite, so that sums stay finite. */
const TOO_LARGE = 1e300;

/** No part can match a character in two ways, so that it never goes back far. */
const NUMBER = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iy;
const NUMBERS = new RegExp(NUMBER, 'gi');
const SPACE = /[ \t\r\n\f]*/y;
const FLAG = /[01]/y;

const COMMANDS = 'mlhvcsqtaz';
/** How many numbers follow each of them. */
const COUNTS = '2211644270';

/** A number, with or without `px`; NaN for any other text. */
export const lengthOf = (text: string): number =>
  Number(text.replace(/px$/i, ''));

/** First `inner`, then `outer`. */
export function joined(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}

/** Where the matrix takes a point. */
const moved = (
  [a, b, c, d, e, f]: Matrix,
  x: number,
  y: number,
): readonly [number, number] => [a * x + c * y + e, b * x + d * y + f];

export const UNMOVED: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix of a `transform`; a list with an error moves nothing. */
export function matrixOf(text: string): Matrix {
  const list = text.trim();
  const item = /[\s,]*([a-z]+)\s*\(([^()]*)\)/iy;
  let matrix = UNMOVED;
  while (item.lastIndex < list.length) {
    const [, name, inner = ''] = item.exec(list) ?? [];
    const given: number[] = [];
    const rest = inner.replace(NUMBERS, (number) => {
      given.push(Number(number));
      return '0';
    });
    // Only space and single commas between numbers may be left.
    const next = /[^\s,0]|,\s*(?:,|$)|^\s*,/.test(rest)
      ? null
      : matrixFrom(name, given);
    if (next === null) return UNMOVED;
    matrix = joined(matrix, next);
  }
  return matrix;
}

function matrixFrom(
  name: string | undefined,
  given: readonly number[],
): Matrix | null {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = given;
  const angle = (a * Math.PI) / 180;
  const [sin, cos, tan] = [Math.sin(angle), Math.cos(angle), Math.tan(angle)];
  switch (`${name} ${given.length}`) {
    case 'matrix 6':
      return [a, b, c, d, e, f];
    case 'translate 1':
    case 'translate 2':
      return [1, 0, 0, 1, a, b];
    case 'scale 1':
      return [a, 0, 0, a, 0, 0];
    case 'scale 2':
      return [a, 0, 0, b, 0, 0];
    case 'rotate 1':
    case 'rotate 3':
      return [
        cos,
        sin,
        -sin,
        cos,
        b - cos * b + sin * c,
        c - sin * b - cos * c,
      ];
    case 'skewX 1':
      return [1, 0, tan, 1, 0, 0];
    case 'skewY 1':
      return [1, tan, 0, 1, 0, 0];
    default:
      return null;
  }
}

/**
 * Turns path data into text of absolute M, L, C and Z, with the matrix applied
 * and the numbers as they come. It ends before the first error; '' when nothing
 * is drawn or a number is not finite. With `closed` every subpath gets its Z,
 * else only those that have one in the data.
 */
export function pathText(
  data: string,
  matrix: Matrix,
  closed: boolean,
): string {
  let at = 0;
  /** Takes what matches here and the space behind it. */
  const take = (what: RegExp): string | undefined => {
    what.lastIndex = at;
    const found = what.exec(data)?.[0];
    if (found !== undefined) {
      SPACE.lastIndex = at + found.length;
      SPACE.exec(data);
      at = SPACE.lastIndex;
    }
    return found;
  };
  let comma = false;
  let text = '';
  let finite = true;
  /** Of the subpath in hand; its M is written with its first segment. */
  let open = false;
  let begun = false;
  let [startX, startY] = [0, 0];
  let [x, y] = [0, 0];
  /** The last control point, and the command that it belongs to. */
  let [controlX, controlY] = [0, 0];
  let last = ' ';

  const write = (letter: string, points: readonly number[]) => {
    text += letter;
    for (let i = 0; i < points.length; i += 2) {
      const [toX, toY] = moved(matrix, points[i]!, points[i + 1]!);
      finite &&= Math.max(Math.abs(toX), Math.abs(toY)) < TOO_LARGE;
      text += `${i > 0 ? ' ' : ''}${toX} ${toY}`;
    }
  };
  /** A line for one point, a cubic curve for three. */
  const draw = (...points: number[]) => {
    if (!open) write('M', [x, y]);
    open = true;
    write(points.length > 2 ? 'C' : 'L', points);
    [x, y] = points.slice(-2) as [number, number];
  };
  const end = (close: boolean) => {
    if (open && close) text += 'Z';
    open = false;
  };
  /** The control point of a smooth curve, after one of the same kind. */
  const mirrored = (kind: string) =>
    kind.includes(last)
      ? ([2 * x - controlX, 2 * y - controlY] as const)
      : ([x, y] as const);
  const drawQuadratic = (
    byX: number,
    byY: number,
    toX: number,
    toY: number,
  ) => {
    draw(
      x + ((byX - x) * 2) / 3,
      y + ((byY - y) * 2) / 3,
      toX + ((byX - toX) * 2) / 3,
      toY + ((byY - toY) * 2) / 3,
      toX,
      toY,
    );
    [controlX, controlY] = [byX, byY];
  };

  /** Curves of at most a quarter turn each. */
  const drawArc = (given: readonly number[]) => {
    const [, , turn = 0, large = 0, forward = 0, toX = 0, toY = 0] = given;
    let [radiusX, radiusY] = [Math.abs(given[0]!), Math.abs(given[1]!)];
    if (toX === x && toY === y) return;
    if (radiusX === 0 || radiusY === 0) {
      draw(toX, toY);
      return;
    }
    const sin = Math.sin((turn * Math.PI) / 180);
    const cos = Math.cos((turn * Math.PI) / 180);
    const [halfX, halfY] = [(toX - x) / 2, (toY - y) / 2];
    // From here on in the plane where the ellipse is a circle of radius 1 and
    // the middle of the chord is at 0: `u` and `v` lead to the end of the arc.
    let u = (cos * halfX + sin * halfY) / radiusX;
    let v = (cos * halfY - sin * halfX) / radiusY;
    const short = Math.hypot(u, v);
    if (short > 1) {
      // The radii are too small to reach both ends.
      radiusX *= short;
      radiusY *= short;
      u /= short;
      v /= short;
    }
    const away =
      Math.sqrt(Math.max(0, 1 / (u * u + v * v) - 1)) *
      (large === forward ? -1 : 1);
    const [centreU, centreV] = [-v * away, u * away];
    const from = Math.atan2(-v - centreV, -u - centreU);
    let sweep = Math.atan2(v - centreV, u - centreU) - from;
    if (forward === 1 && sweep < 0) sweep += 2 * Math.PI;
    if (forward === 0 && sweep > 0) sweep -= 2 * Math.PI;

    const pieces = Math.max(
      1,
      Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9),
    );
    const reach = (4 / 3) * Math.tan(sweep / pieces / 4);
    const ellipse: Matrix = [
      cos * radiusX,
      sin * radiusX,
      -sin * radiusY,
      cos * radiusY,
      (x + toX) / 2,
      (y + toY) / 2,
    ];
    /** The point at an angle, moved along the circle's tangent there. */
    const pointAt = (angle: number, along: number) =>
      moved(
        ellipse,
        centreU + Math.cos(angle) - along * Math.sin(angle),
        centreV + Math.sin(angle) + along * Math.cos(angle),
      );
    for (let i = 1; i <= pieces; i += 1) {
      const end = from + (sweep * i) / pieces;
      draw(
        ...pointAt(end - sweep / pieces, reach),
        ...pointAt(end, -reach),
        ...(i < pieces ? pointAt(end, 0) : [toX, toY]),
      );
    }
  };

  take(SPACE);
  for (;;) {
    const command = take(/[mlhvcsqtaz]/iy);
    let letter = command?.toLowerCase();
    // A path begins with a move, or it is none.
    if (letter === undefined || !(begun || letter === 'm')) break;
    const relative = letter === command;
    const count = Number(COUNTS[COMMANDS.indexOf(letter)]);
    let read = true;
    do {
      const given: number[] = [];
      while (read && given.length < count) {
        const flag =
          letter === 'a' && (given.length === 3 || given.length === 4);
        const found = take(flag ? FLAG : NUMBER);
        read = found !== undefined;
        given.push(Number(found));
        comma = take(/,/y) !== undefined;
      }
      if (!read) break;
      if (relative) {
        for (let i = letter === 'a' ? 5 : 0; i < count; i += 1) {
          const across = letter === 'a' ? i === 5 : i % 2 === 0;
          given[i]! += across && letter !== 'v' ? x : y;
        }
      }
      const [p = 0, q = 0, r = 0, s = 0] = given;
      switch (letter) {
        case 'm':
          end(closed);
          [x, y] = [startX, startY] = [p, q];
          begun = true;
          // Further points are lines.
          letter = 'l';
          break;
        case 'h':
          draw(p, y);
          break;
        case 'v':
          draw(x, p);
          break;
        case 's':
          draw(...mirrored('cs'), p, q, r, s);
          [controlX, controlY] = [p, q];
          break;
        case 'q':
          drawQuadratic(p, q, r, s);
          break;
        case 't':
          drawQuadratic(...mirrored('qt'), p, q);
          break;
        case 'a':
          drawArc(given);
          break;
        case 'z':
          end(true);
          [x, y] = [startX, startY];
          break;
        default:
          draw(...given);
          [controlX, controlY] = [r, s];
      }
      last = letter;
      // Nothing may follow a Z but a command.
    } while (count > 0 && (comma || /[\d.+-]/.test(data.charAt(at))));
    if (!read) break;
  }
  end(closed);
  return finite ? text : '';
}
