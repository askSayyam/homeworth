/**
 * StakeTag: the estimate card. Styled after the waterproof tag a surveyor
 * ties to a stake: a punched eyelet, the value in the measurement face, and
 * the prediction interval drawn as a dimension line with the estimate marked.
 */
import { money, moneyShort, pct } from "@/lib/format";

type Props = {
  price: number;
  low: number;
  high: number;
  coverage?: number;
  title?: string;
  meta?: React.ReactNode;
  children?: React.ReactNode;
  tone?: "light" | "dark";
  className?: string;
};

export function IntervalLine({ low, high, price, tone = "light" }: { low: number; high: number; price: number; tone?: "light" | "dark" }) {
  const at = Math.min(100, Math.max(0, ((price - low) / Math.max(1, high - low)) * 100));
  const muted = tone === "dark" ? "text-fog" : "text-muted";
  return (
    <div aria-label={`Likely range ${money(low)} to ${money(high)}`}>
      <div className="relative h-6">
        <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-flag" />
        <span className="absolute left-0 top-1/2 h-3.5 w-px -translate-y-1/2 rotate-45 bg-flag" style={{ width: 1.5 }} />
        <span className="absolute right-0 top-1/2 h-3.5 -translate-y-1/2 rotate-45 bg-flag" style={{ width: 1.5 }} />
        <span className="absolute top-1/2 h-5 w-1 -translate-x-1/2 -translate-y-1/2 bg-flag" style={{ left: `${at}%` }} />
      </div>
      <div className={`num mt-1 flex justify-between text-xs ${muted}`}>
        <span>{moneyShort(low)}</span>
        <span>{moneyShort(high)}</span>
      </div>
    </div>
  );
}

export function StakeTag({ price, low, high, coverage, title = "Estimated value", meta, children, tone = "light", className = "" }: Props) {
  const dark = tone === "dark";
  return (
    <div
      className={`relative border p-5 shadow-[0_18px_40px_-24px_rgba(18,22,20,.45)] sm:p-6 ${
        dark ? "border-ink-line bg-ink-2 text-vellum" : "border-line bg-raised text-text"
      } ${className}`}
    >
      <span aria-hidden className={`absolute right-5 top-5 h-3.5 w-3.5 rounded-full border-2 ${dark ? "border-ink-line bg-ink" : "border-line-strong bg-surface"}`} />
      <p className={`text-sm ${dark ? "text-fog" : "text-muted"}`}>{title}</p>
      <p className="num mt-2 text-[clamp(2rem,3.4vw,2.8rem)] font-medium leading-none tracking-tight">{money(Math.round(price / 1000) * 1000)}</p>
      <div className="mt-5">
        <IntervalLine low={low} high={high} price={price} tone={tone} />
      </div>
      {coverage != null && (
        <p className={`mt-3 text-xs leading-relaxed ${dark ? "text-fog" : "text-muted"}`}>
          Likely range. It held the true price for {pct(coverage, 0)} of homes in the test set.
        </p>
      )}
      {meta && <div className={`mt-4 border-t pt-4 text-sm ${dark ? "border-ink-line" : "border-line"}`}>{meta}</div>}
      {children}
    </div>
  );
}
