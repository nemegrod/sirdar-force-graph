import type { ReactNode } from 'react';

interface ButtonProps {
  children: ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}

/** A button with words. Its size follows the card it stands in. */
export function Button({
  children,
  onClick,
  variant = 'primary',
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`sfg-button sfg-button-${variant}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
