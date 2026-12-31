import { DEFAULT_TEXTS, resolveTexts } from './texts.js';
import type {
  GraphSettings,
  LayoutKind,
  Optional,
  ResolvedSettings,
  SliderRange,
} from './types.js';

/** The settings in force where the application gives none. */
export const DEFAULT_SETTINGS: ResolvedSettings = {
  layout: {
    kind: 'force',
    centrePull: 0.05,
    repulsionReach: 600,
  },
  sliders: {
    textSize: { min: 8, normal: 12, max: 36, step: 1 },
    linkDistance: { min: 30, normal: 80, max: 200, step: 10 },
    repulsion: { min: 50, normal: 300, max: 800, step: 50 },
    limit: { min: 100, normal: null, max: 3000, step: 100 },
  },
  spacing: { aroundNode: 6, minLinkLength: 40 },
  tile: { thickness: 4 },
  zoom: { min: 0.2, max: 4, maxFit: 1.5 },
  selection: { max: 1 },
  labels: { maxLength: 24, hideLinkNamesBelow: 0.6, nodes: true, links: false },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  texts: DEFAULT_TEXTS,
};

const LAYOUTS: readonly unknown[] = [
  'force',
  'layered',
  'radial',
  'grouped',
] satisfies LayoutKind[];

export function isLayout(kind: unknown): kind is LayoutKind {
  return LAYOUTS.includes(kind);
}

type Test = (value: number) => boolean;
const notNegative: Test = (value) => value >= 0;
const positive: Test = (value) => value > 0;
const count: Test = (value) => value >= 1 && Number.isInteger(value);

function number(value: unknown, fallback: number, usable: Test): number {
  return typeof value === 'number' && Number.isFinite(value) && usable(value)
    ? value
    : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function clamp(
  value: number,
  { min, max }: { readonly min: number; readonly max: number },
): number {
  return Math.min(max, Math.max(min, value));
}

type Sliders = ResolvedSettings['sliders'];

/** The normal values that the application gives and that can be used. */
function ownNormals(given: GraphSettings | undefined) {
  const own = (slider: keyof Sliders, usable = positive) => {
    const normal = number(given?.sliders?.[slider]?.normal, NaN, usable);
    return Number.isNaN(normal) ? null : normal;
  };
  return {
    textSize: own('textSize'),
    linkDistance: own('linkDistance'),
    repulsion: own('repulsion'),
    limit: own('limit', count),
  };
}

/**
 * What the application says the sliders start at, whatever the ranges are: when
 * it is another, the choice of the user goes. Null for a size of the text that
 * the style sheet decides, and for no limit.
 */
export function givenNormals(given: GraphSettings | undefined) {
  const own = ownNormals(given);
  const { linkDistance, repulsion } = DEFAULT_SETTINGS.sliders;
  return {
    ...own,
    linkDistance: own.linkDistance ?? linkDistance.normal,
    repulsion: own.repulsion ?? repulsion.normal,
  };
}

/**
 * Each member by itself. The range reaches out to `own`, a normal value that
 * was given; a default one is taken into the range.
 */
function range(
  given: Optional<SliderRange<number | null>> | undefined,
  fallback: SliderRange<number | null>,
  own: number | null,
  low: Test = positive,
  other: Test = positive,
): SliderRange {
  const reaching = (min: number, max: number) => ({
    min: Math.min(min, own ?? min),
    max: Math.max(max, own ?? max),
  });
  let ends = reaching(
    number(given?.min, fallback.min, low),
    number(given?.max, fallback.max, other),
  );
  if (ends.min >= ends.max) ends = reaching(fallback.min, fallback.max);
  return {
    ...ends,
    normal: own ?? clamp(fallback.normal ?? ends.min, ends),
    step: number(given?.step, fallback.step, other),
  };
}

/** Every object and array anew and frozen, at each level. */
function frozenCopy<T>(value: T): T;
function frozenCopy(value: unknown): unknown {
  if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy));
  if (typeof value !== 'object' || value === null) return value;
  return Object.freeze(
    Object.fromEntries(
      Object.entries(value).map(([key, member]) => [key, frozenCopy(member)]),
    ),
  );
}

/**
 * Fills in the defaults. A value that cannot be used counts as omitted. The
 * result holds neither a default nor an object of the application, and nothing
 * in it can be altered. `fontSize` is that of the style sheet, in px.
 */
export function resolveSettings(
  given: GraphSettings | undefined,
  fontSize = DEFAULT_SETTINGS.sliders.textSize.normal,
): ResolvedSettings {
  const { layout, sliders, spacing, tile, zoom, selection, labels, insets } =
    given ?? {};
  const standard = DEFAULT_SETTINGS;

  const own = ownNormals(given);
  let scales = {
    min: number(zoom?.min, standard.zoom.min, positive),
    max: number(zoom?.max, standard.zoom.max, positive),
  };
  if (scales.min >= scales.max) scales = standard.zoom;

  return frozenCopy<ResolvedSettings>({
    layout: {
      kind: isLayout(layout?.kind) ? layout.kind : standard.layout.kind,
      centrePull: number(
        layout?.centrePull,
        standard.layout.centrePull,
        notNegative,
      ),
      repulsionReach: number(
        layout?.repulsionReach,
        standard.layout.repulsionReach,
        positive,
      ),
    },
    sliders: {
      textSize: range(
        sliders?.textSize,
        standard.sliders.textSize,
        own.textSize ?? fontSize,
      ),
      linkDistance: range(
        sliders?.linkDistance,
        standard.sliders.linkDistance,
        own.linkDistance,
        notNegative,
      ),
      repulsion: range(
        sliders?.repulsion,
        standard.sliders.repulsion,
        own.repulsion,
        notNegative,
      ),
      limit: {
        ...range(
          sliders?.limit,
          standard.sliders.limit,
          own.limit,
          count,
          count,
        ),
        normal: own.limit,
      },
    },
    spacing: {
      aroundNode: number(
        spacing?.aroundNode,
        standard.spacing.aroundNode,
        notNegative,
      ),
      minLinkLength: number(
        spacing?.minLinkLength,
        standard.spacing.minLinkLength,
        notNegative,
      ),
    },
    tile: {
      thickness: number(tile?.thickness, standard.tile.thickness, positive),
    },
    zoom: {
      min: scales.min,
      max: scales.max,
      maxFit: clamp(
        number(zoom?.maxFit, standard.zoom.maxFit, positive),
        scales,
      ),
    },
    selection: {
      max: number(selection?.max, standard.selection.max, count),
    },
    labels: {
      maxLength: number(labels?.maxLength, standard.labels.maxLength, count),
      hideLinkNamesBelow: number(
        labels?.hideLinkNamesBelow,
        standard.labels.hideLinkNamesBelow,
        notNegative,
      ),
      nodes: flag(labels?.nodes, standard.labels.nodes),
      links: flag(labels?.links, standard.labels.links),
    },
    insets: {
      top: number(insets?.top, 0, notNegative),
      right: number(insets?.right, 0, notNegative),
      bottom: number(insets?.bottom, 0, notNegative),
      left: number(insets?.left, 0, notNegative),
    },
    texts: resolveTexts(given?.texts),
  });
}
