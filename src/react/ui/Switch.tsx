import { useId } from 'react';

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="sfg-switch">
      <input
        id={id}
        className="sfg-switch-input"
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label className="sfg-switch-label" htmlFor={id}>
        {label}
      </label>
    </div>
  );
}
