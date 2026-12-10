/** One comparable sale, measured against the subject's estimate. */
import type { Comparable } from "@/lib/api";
import { dateShort, money, num, signedMoney } from "@/lib/format";

type Props = {
  comp: Comparable;
  estimate?: number;
  rank?: number;
  active?: boolean;
  onHover?: (id: number | null) => void;
  className?: string;
};

export function CompCard({ comp, estimate, rank, active, onHover, className = "" }: Props) {
  const diff = estimate ? comp.price - estimate : null;
  return (
    <article
      data-flip-id={`comp-${comp.id}`}
      onMouseEnter={() => onHover?.(comp.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(comp.id)}
      onBlur={() => onHover?.(null)}
      tabIndex={onHover ? 0 : undefined}
      className={`group relative border bg-raised p-4 transition-[border-color,box-shadow] duration-200 ${
        active ? "border-stake shadow-[0_10px_30px_-18px_rgba(125,85,39,.8)]" : "border-line hover:border-line-strong"
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="num text-lg font-medium leading-tight">{money(comp.price)}</p>
          <p className="mt-1 text-xs text-muted">Sold {dateShort(comp.sold_on)}</p>
        </div>
        {rank != null && (
          <span className="num grid h-7 min-w-7 place-items-center border border-stake px-1.5 text-xs text-stake-ink" aria-label={`Rank ${rank}`}>
            {rank}
          </span>
        )}
      </div>
      <dl className="num mt-4 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted" style={{ fontFamily: "var(--font-sans)" }}>Area</dt>
          <dd>{num(comp.sqft_living)} ft²</dd>
        </div>
        <div>
          <dt className="text-muted" style={{ fontFamily: "var(--font-sans)" }}>Rooms</dt>
          <dd>
            {comp.bedrooms} bd · {comp.bathrooms} ba
          </dd>
        </div>
        <div>
          <dt className="text-muted" style={{ fontFamily: "var(--font-sans)" }}>Distance</dt>
          <dd>{num(comp.distance_km, 2)} km</dd>
        </div>
      </dl>
      <div className="mt-4">
        <div className="flex justify-between text-xs text-muted">
          <span>Similarity</span>
          <span className="num">{Math.round(comp.similarity * 100)}</span>
        </div>
        <div className="mt-1 h-1.5 bg-sunk">
          <div className="h-full bg-stake" style={{ width: `${comp.similarity * 100}%` }} />
        </div>
      </div>
      {diff != null && (
        <p className={`num mt-3 text-xs ${diff >= 0 ? "text-link" : "text-accent-text"}`}>
          {signedMoney(diff)} vs estimate
        </p>
      )}
    </article>
  );
}
