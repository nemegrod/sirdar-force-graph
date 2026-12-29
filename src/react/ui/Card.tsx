import type { ReactNode, Ref } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  role?: 'status';
  ref?: Ref<HTMLDivElement>;
}

export function Card({ children, className, role, ref }: CardProps) {
  return (
    <div
      ref={ref}
      className={className ? `sfg-card ${className}` : 'sfg-card'}
      role={role}
    >
      <div className="sfg-card-body">{children}</div>
    </div>
  );
}
