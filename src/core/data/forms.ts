import type { GraphMesh, GraphNode } from '../types.js';
import { isColour } from './colour.js';
import { sameContent } from './compare-graphs.js';
import type { Graph } from './graph.js';

/**
 * What is inside an SVG shape. The middle of the upright box round the forms is
 * (0, 0), their point farthest from there is at the distance 1, and y runs down.
 * The forms are measured, and their contour runs, without the width of lines.
 */
export interface Drawing {
  /** In the order of painting, never empty. */
  readonly forms: readonly {
    /**
     * Path text of absolute M, L, C and Z, as `isPathText` takes it. A subpath
     * can lack its Z only when there is a line.
     */
    readonly d: string;
    readonly evenOdd: boolean;
    /** A colour that the browser takes; absent when it is not filled. */
    readonly fill?: string;
    /** The colour of the node goes before `fill`, when it gives one. */
    readonly current?: true;
    /** Over the fill. A form has a fill, a line or both. */
    readonly line?: DrawnLine;
  }[];
  /** The outer contour, path text without C and with numbers from -1 to 1. */
  readonly outer: string;
  /** The y of its lowest point. */
  readonly bottom: number;
  /** Something that is not filled lies inside the outer contour. */
  readonly holes: boolean;
}

/** The line along a form. */
export interface DrawnLine {
  readonly color: string;
  /** As that of a fill. */
  readonly current?: true;
  /** In the unit of the drawing, or in px when it is `fixed`. */
  readonly width: number;
  /** It has the same width at every size of the node. */
  readonly fixed?: true;
  /** Measured as the width; without it the line is closed. */
  readonly dash?: readonly number[];
  readonly join: 'miter' | 'round' | 'bevel';
  readonly cap: 'butt' | 'round' | 'square';
}

/** The widest line, and how many numbers a pattern of dashes can have. */
export const WIDEST = 10_000_000;
export const MOST_IN_DASH = 1_000;

/** The forms of a node in 2D and in 3D. */
export interface NodeForms {
  /** In 2D; false for a picture. */
  readonly square: boolean;
  /** Drawn in 2D in place of a circle or square. */
  readonly picture: Drawing | null;
  /** A drawing stands for a plate cut to its contour. */
  readonly form3D: 'sphere' | 'cube' | Drawing | GraphMesh;
}

/** Half the side of a square over the radius of the circle of equal area. */
const SQUARE_HALF = Math.sqrt(Math.PI) / 2;

/** Half the width of a circle or picture, or of a square of a circle's area. */
export function halfWidth(size: number, square: boolean): number {
  return square ? size * SQUARE_HALF : size;
}

/** The form in 3D of a node that is given none of its own. */
export function followingForm({
  square,
  picture,
}: Pick<NodeForms, 'square' | 'picture'>): 'sphere' | 'cube' | Drawing {
  return picture ?? (square ? 'cube' : 'sphere');
}

/**
 * Whether the colour of a node is seen in the picture it is given. It looks at
 * what the application gave, before any check, and stops where that is not built
 * as a shape is.
 */
export function showsColour(shape: unknown): boolean {
  if (!isObject(shape) || !('drawing' in shape)) return false;
  const { drawing } = shape;
  if (!isObject(drawing) || !('forms' in drawing)) return false;
  if (!Array.isArray(drawing.forms)) return false;
  for (const form of drawing.forms as readonly unknown[]) {
    if (!isObject(form)) return false;
    if (asksForColour(form)) return true;
    if ('line' in form && isObject(form.line) && asksForColour(form.line)) {
      return true;
    }
  }
  return false;
}

const asksForColour = (paint: object) =>
  'current' in paint && paint.current === true;

/** Reads the forms of nodes and the shapes in the marks of links. */
export interface FormReader {
  node(given: GraphNode): NodeForms & { readonly usable: boolean };
  /** The drawing of a shape; null for what cannot be used. */
  drawing(shape: unknown): Drawing | null;
}

/**
 * Reads the forms of one delivery. Drawings and meshes of equal
 * content become one object, that of the graph before when it has one, so that
 * from then on equal ones are identical.
 */
export function formReader(before: Graph | null): FormReader {
  const known = [...(before?.nodes.values() ?? [])];
  const drawings = new Kept(
    isDrawing,
    sameContent,
    [
      ...known.map(({ picture }) => picture),
      ...(before?.links ?? []).map(({ mark }) => mark?.picture),
    ].flatMap((picture) => picture ?? []),
  );
  const meshes = new Kept(
    isMesh,
    sameMesh,
    known.flatMap(({ form3D }) => (isMesh(form3D) ? form3D : [])),
  );

  const drawing = (shape: unknown) =>
    isObject(shape) && 'drawing' in shape ? drawings.of(shape.drawing) : null;
  const node = ({ shape, shape3D }: GraphNode) => {
    const square = shape === 'square';
    const picture = drawing(shape);
    const own =
      shape3D === 'sphere' || shape3D === 'cube' ? shape3D : meshes.of(shape3D);
    return {
      square,
      picture,
      form3D: own ?? followingForm({ square, picture }),
      usable:
        (shape === undefined ||
          shape === 'circle' ||
          square ||
          picture !== null) &&
        (shape3D === undefined || own !== null),
    };
  };
  return { node, drawing };
}

/** Finds for a value the usable object of equal content that was met first. */
class Kept<T extends object> {
  private readonly usable: (value: unknown) => value is T;
  private readonly same: (a: T, b: T) => boolean;
  private readonly known: Set<T>;
  /** Each object is examined once, however many nodes share it. */
  private readonly answers = new Map<unknown, T | null>();

  constructor(
    usable: (value: unknown) => value is T,
    same: (a: T, b: T) => boolean,
    known: Iterable<T>,
  ) {
    this.usable = usable;
    this.same = same;
    this.known = new Set(known);
  }

  /** Null for a value that cannot be used. */
  of(value: unknown): T | null {
    let answer = this.answers.get(value);
    if (answer === undefined) {
      answer = this.usable(value) ? this.find(value) : null;
      this.answers.set(value, answer);
    }
    return answer;
  }

  private find(item: T): T {
    if (this.known.has(item)) return item;
    for (const other of this.known) {
      if (this.same(other, item)) return other;
    }
    this.known.add(item);
    return item;
  }
}

/**
 * Checked although a shape is made by the package: one can also come out of a
 * store or a message, and an address as a fill would be fetched by the page.
 * Whatever reads a drawing later relies on this and handles no errors.
 */
function isDrawing(value: unknown): value is Drawing {
  if (!isObject(value)) return false;
  const { forms, outer, bottom, holes } = value as Partial<
    Record<keyof Drawing, unknown>
  >;
  return (
    Array.isArray(forms) &&
    areForms(forms) &&
    isPathText(outer, 'contour') &&
    typeof bottom === 'number' &&
    Math.abs(bottom) <= 1 &&
    typeof holes === 'boolean'
  );
}

/**
 * Ends at the first that is none. A gap counts as one, which `every` would pass
 * over, and nothing is copied, since a length can be claimed without content.
 */
function areForms(values: readonly unknown[]): boolean {
  for (const value of values) if (!isForm(value)) return false;
  return values.length > 0;
}

function isForm(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { d, evenOdd, fill, current, line } = value as Partial<
    Record<keyof Drawing['forms'][number], unknown>
  >;
  const lined = line !== undefined;
  return (
    isPathText(d, lined ? 'line' : 'area') &&
    typeof evenOdd === 'boolean' &&
    (fill === undefined && current === undefined
      ? lined
      : isPaint(fill, current)) &&
    (!lined || isLine(line))
  );
}

const isPaint = (colour: unknown, current: unknown) =>
  typeof colour === 'string' && isColour(colour) && isTrueOrAbsent(current);

const isTrueOrAbsent = (value: unknown) =>
  value === undefined || value === true;

function isLine(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { color, current, width, fixed, dash, join, cap } = value as Partial<
    Record<keyof DrawnLine, unknown>
  >;
  return (
    isPaint(color, current) &&
    typeof width === 'number' &&
    width > 0 &&
    width <= WIDEST &&
    isTrueOrAbsent(fixed) &&
    (dash === undefined || isDash(dash)) &&
    (join === 'miter' || join === 'round' || join === 'bevel') &&
    (cap === 'butt' || cap === 'round' || cap === 'square')
  );
}

/** Numbers of which one at least is above 0, or a dash would have no length. */
function isDash(values: unknown): boolean {
  if (!Array.isArray(values) || values.length > MOST_IN_DASH) return false;
  let some = false;
  for (const value of values as readonly unknown[]) {
    if (typeof value !== 'number' || !(value >= 0 && value < Infinity)) {
      return false;
    }
    some ||= value > 0;
  }
  return some;
}

const NUMBER = String.raw`-?\d{1,7}(?:\.\d{1,5})?`;
/** One letter with its numbers, from the place where the last one ended. */
const SEGMENT = new RegExp(
  ` ?(?:([ML]) ?(${NUMBER})[ ,](${NUMBER})|(C) ?${NUMBER}(?:[ ,]${NUMBER}){5}|(Z) ?)`,
  'y',
);

/**
 * Whether the text is one or more subpaths of an M, at least one L or C, and a
 * Z, which that of a line can lack. A contour has no C, and its numbers lie from
 * -1 to 1. It is read segment by segment: one expression over a long text could
 * exhaust the stack.
 */
function isPathText(
  text: unknown,
  of: 'area' | 'line' | 'contour',
): text is string {
  if (typeof text !== 'string' || text === '') return false;
  /** Of the subpath that is not closed yet; 0: there is none. */
  let segments = 0;
  const isEnded = () => segments === 0 || (of === 'line' && segments > 1);
  for (let at = 0; at < text.length; at = SEGMENT.lastIndex) {
    SEGMENT.lastIndex = at;
    const found = SEGMENT.exec(text);
    if (found === null) return false;
    const [, straight, x, y, curve] = found;
    if (of === 'contour') {
      if (curve !== undefined) return false;
      if (Math.abs(Number(x ?? 0)) > 1 || Math.abs(Number(y ?? 0)) > 1) {
        return false;
      }
    }
    if (straight === 'M') {
      if (!isEnded()) return false;
      segments = 1;
    } else if (straight === 'L' || curve !== undefined) {
      if (segments === 0) return false;
      segments += 1;
    } else {
      if (segments < 2) return false;
      segments = 0;
    }
  }
  return isEnded();
}

/** Its numbers are examined when 3D shows it. */
function isMesh(value: unknown): value is GraphMesh {
  if (!isObject(value)) return false;
  const { corners, triangles, parts } = value as Partial<
    Record<keyof GraphMesh, unknown>
  >;
  return (
    Array.isArray(corners) && (Array.isArray(triangles) || Array.isArray(parts))
  );
}

/**
 * Equal content. Meshes often have the same triangles and differ in a corner,
 * so the corners are looked at first, up to the first number that differs.
 */
function sameMesh(a: GraphMesh, b: GraphMesh): boolean {
  if (a.corners.length !== b.corners.length) return false;
  for (let i = 0; i < a.corners.length; i += 1) {
    // A length can be claimed without content, so a gap ends it.
    if (!(i in a.corners)) return false;
    const value: unknown = a.corners[i];
    if (typeof value === 'number' && !Object.is(value, b.corners[i])) {
      return false;
    }
  }
  return sameContent(a, b);
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
