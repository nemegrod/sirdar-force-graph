import { useId } from 'react';
import type { Ref } from 'react';
import { Icon } from './Icon.js';
import type { IconName } from './Icon.js';
import { Tooltip, useTooltip } from './Tooltip.js';

interface IconButtonProps {
  icon: IconName;
  /** The accessible name, and the first line of the tooltip. */
  name: string;
  onClick: () => void;
  /**
   * Exposed as disabled and a press does nothing, but it keeps keyboard focus,
   * so that its name can be read.
   */
  unavailable?: boolean;
  /** Why it is unavailable: the second line of the tooltip. */
  reason?: string | undefined;
  /** What it opens; with a menu the Down key does what a click does. */
  popup?: 'menu' | 'dialog';
  /** Given with `popup`: whether that is open. */
  open?: boolean;
  controls?: string | undefined;
  /** A toggle: whether it is on. Not given with `popup`. */
  pressed?: boolean;
  /** While available: the second line of the tooltip. */
  note?: string | undefined;
  /** Further lines of the tooltip only, in no name or description. */
  tips?: readonly string[] | undefined;
  /** Small, inside the right end of a field. */
  inField?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** A button that shows an icon. Its name is spoken and stands in the tooltip. */
export function IconButton({
  icon,
  name,
  onClick,
  unavailable = false,
  reason,
  popup,
  open = false,
  controls,
  pressed,
  note,
  tips,
  inField = false,
  ref,
}: IconButtonProps) {
  const reasonId = useId();
  const { at, on } = useTooltip(open);
  const why = unavailable ? reason : note;
  return (
    <>
      <button
        {...on}
        ref={ref}
        type="button"
        className={
          inField ? 'sfg-icon-button sfg-icon-button-field' : 'sfg-icon-button'
        }
        aria-label={name}
        aria-disabled={unavailable || undefined}
        aria-describedby={why === undefined ? undefined : reasonId}
        aria-pressed={pressed}
        aria-haspopup={popup}
        aria-expanded={popup === undefined ? undefined : open}
        aria-controls={controls}
        onClick={() => {
          on.onClick();
          if (!unavailable) onClick();
        }}
        onKeyDown={
          popup === 'menu'
            ? (event) => {
                if (event.key !== 'ArrowDown') return;
                event.preventDefault();
                on.onClick();
                if (!unavailable) onClick();
              }
            : undefined
        }
      >
        <Icon name={icon} />
      </button>
      {/* Read also while the tooltip is away. */}
      {why !== undefined && (
        <span id={reasonId} hidden>
          {why}
        </span>
      )}
      {at !== null && (
        <Tooltip at={at} side="above">
          <div>{name}</div>
          {why !== undefined && <div>{why}</div>}
          {tips?.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </Tooltip>
      )}
    </>
  );
}
