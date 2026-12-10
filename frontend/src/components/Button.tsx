import { forwardRef } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const styles: Record<Variant, string> = {
  primary: "bg-flag text-ink hover:bg-[#ff5c9d] disabled:bg-concrete disabled:text-graphite",
  secondary: "border border-line-strong bg-raised text-text hover:border-text disabled:text-muted",
  ghost: "text-text hover:bg-sunk disabled:text-muted",
  danger: "border border-apwa-red text-apwa-red hover:bg-apwa-red hover:text-white",
};

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: "md" | "sm" };

/** Square-cornered action button; shows a driven-stake spinner while busy. */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = "primary", loading, size = "md", className = "", children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed ${
        size === "sm" ? "h-9 px-3 text-sm" : "h-11 px-5"
      } ${styles[variant]} ${className}`}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-4 w-4 ${className}`} aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2">
        <animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur=".8s" repeatCount="indefinite" />
      </path>
    </svg>
  );
}
