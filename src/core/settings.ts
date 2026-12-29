import { DEFAULT_TEXTS, resolveTexts } from './texts.js';
import type {
  GraphSettings,
  LayoutKind,
  ResolvedSettings,
  SliderRange,
} from './types.js';

/** The settings in force where the application gives none. */
export const DEFAULT_SETTINGS: ResolvedSettings = {
  layout: {
    kind: 'force',
    repulsion: 300,
    linkDistance: 80,
    centrePull: 0.05,
    repulsionReach: 600,
  },
  sliders: {
    repulsion: { min: 50, max: 800, step: 50 },
    linkDistance: { min: 30, max: 200, step: 10 },
  },
  spacing: { aroundNode: 6, minLinkLength: 40 },
  tile: { thickness: 4 },
  zoom: { min: 0.2, max: 4, maxFit: 1.5 },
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

function range(
  given: SliderRange | undefined,
  fallback: SliderRange,
): SliderRange {
  const min = number(given?.min, NaN, notNegative);
  const max = number(given?.max, NaN, positive);
  const step = number(given?.step, NaN, positive);
  // False as well when one of them cannot be used.
  return min < max && step > 0 ? { min, max, step } : fallback;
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
 * Fills in the defaults. A value that cannot be used counts as omitted, and a
 * starting value is taken into the range of its slider. The result holds neither
 * a default nor an object of the application, and nothing in it can be altered.
 */
export function resolveSettings(
  given: GraphSettings | undefined,
): ResolvedSettings {
  const { layout, sliders, spacing, tile, zoom, labels, insets } = given ?? {};
  const standard = DEFAULT_SETTINGS;

  const repulsion = range(sliders?.repulsion, standard.sliders.repulsion);
  const linkDistance = range(
    sliders?.linkDistance,
    standard.sliders.linkDistance,
  );
  let scales = {
    min: number(zoom?.min, standard.zoom.min, positive),
    max: number(zoom?.max, standard.zoom.max, positive),
  };
  if (scales.min >= scales.max) scales = standard.zoom;

  return frozenCopy<ResolvedSettings>({
    layout: {
      kind: isLayout(layout?.kind) ? layout.kind : standard.layout.kind,
      repulsion: clamp(
        number(layout?.repulsion, standard.layout.repulsion, notNegative),
        repulsion,
      ),
      linkDistance: clamp(
        number(layout?.linkDistance, standard.layout.linkDistance, positive),
        linkDistance,
      ),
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
    sliders: { repulsion, linkDistance },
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
    labels: {
      maxLength: number(
        labels?.maxLength,
        standard.labels.maxLength,
        (value) => value >= 1 && Number.isInteger(value),
      ),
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
