import type { ReactNode } from 'react';

interface ButtonProps {
  children: ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
  /** A press then does nothing. */
  unavailable?: boolean;
}

/** A button with words. Its size follows the card it stands in. */
export function Button({
  children,
  onClick,
  variant = 'primary',
  unavailable = false,
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`sfg-button sfg-button-${variant}`}
      aria-disabled={unavailable || undefined}
      onClick={unavailable ? undefined : onClick}
    >
      {children}
    </button>
  );
}
