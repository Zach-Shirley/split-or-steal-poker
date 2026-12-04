import { useEffect, useState } from 'react';

/**
 * A number input you can freely clear and retype. The value is only checked
 * and clamped when you leave the field or press Enter, never mid-typing.
 */
export function NumberField({ value, onCommit, min, max, step, className, onEnter, ariaLabel }: {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  /** Called with the committed value when Enter is pressed. */
  onEnter?: (n: number) => void;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(String(value));
  }, [value, editing]);

  const commit = (): number => {
    let n = Math.round(Number(text));
    if (!Number.isFinite(n) || text.trim() === '') n = value;
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    setText(String(n));
    onCommit(n);
    return n;
  };

  return (
    <input
      type="number"
      className={className}
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={editing ? text : String(value)}
      onFocus={() => {
        setEditing(true);
        setText(String(value));
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        commit();
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const n = commit();
          onEnter?.(n);
        }
      }}
    />
  );
}
