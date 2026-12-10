/** Labelled, controlled input with helper text and an inline error that is
 * announced to screen readers and tied to the field. */
import { useId } from "react";

type Props = {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: React.ReactNode;
  type?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  suffix?: string;
  mono?: boolean;
  className?: string;
  onBlur?: () => void;
};

export function FormField({ label, value, onChange, error, hint, type = "text", autoComplete, inputMode, suffix, mono, className = "", onBlur }: Props) {
  const id = useId();
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-text">
        {label}
      </label>
      <div
        className={`mt-1.5 flex h-11 items-center border bg-raised transition-colors focus-within:border-chalk ${
          error ? "border-apwa-red" : "border-line-strong"
        }`}
      >
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          autoComplete={autoComplete}
          inputMode={inputMode}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className={`h-full w-full min-w-0 bg-transparent px-3 text-base text-text outline-none placeholder:text-muted ${mono ? "num" : ""}`}
        />
        {suffix && <span className="pr-3 text-sm text-muted">{suffix}</span>}
      </div>
      {hint && !error && (
        <div id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
          {hint}
        </div>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-1.5 text-xs font-medium text-apwa-red">
          {error}
        </p>
      )}
    </div>
  );
}
