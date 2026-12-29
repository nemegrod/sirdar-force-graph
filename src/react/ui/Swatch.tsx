import type { CSSProperties } from 'react';

interface SwatchProps {
  /** The colour of the node as drawn; null for the colour of nodes without. */
  color: string | null;
  pattern: 'none' | 'dot' | 'hatch';
  /** Keeps its place and shows nothing. */
  empty: boolean;
}

/** The look of a node beside its name. Decoration only. */
export function Swatch({ color, pattern, empty }: SwatchProps) {
  return (
    <span
      className={
        pattern === 'none' ? 'sfg-swatch' : `sfg-swatch sfg-swatch-${pattern}`
      }
      // Set through the style object, which a strict security policy allows.
      style={
        empty
          ? { visibility: 'hidden' }
          : color === null
            ? undefined
            : ({ '--sfgi-fill': color } as CSSProperties)
      }
      aria-hidden="true"
    />
  );
}
