"use client";

/**
 * The hero's working action: three facts about your home. /predict needs an
 * account, so the draft is kept in sessionStorage, the visitor signs up or in,
 * and the workspace runs the estimate the moment it opens.
 */
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import market from "@/data/market.snapshot.json";
import { useAuth } from "@/hooks/useAuth";

export const DRAFT_KEY = "hw_draft";
const zips = [...market.by_zip].sort((a, b) => (a.area ?? "").localeCompare(b.area ?? "") || a.zipcode.localeCompare(b.zipcode));

type Props = { tone?: "dark" | "light"; id?: string };

export function QuickEstimate({ tone = "dark", id }: Props) {
  const router = useRouter();
  const { status } = useAuth();
  const uid = useId();
  const [zipcode, setZip] = useState("98033");
  const [sqft, setSqft] = useState("2100");
  const [beds, setBeds] = useState("3");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const s = Number(sqft);
    if (!Number.isFinite(s) || s < 300 || s > 10000) {
      setError("Living area should be between 300 and 10,000 sq ft.");
      return;
    }
    setError(null);
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ zipcode, sqft_living: s, bedrooms: Number(beds) }));
    } catch {}
    router.push(status === "authenticated" ? "/app" : "/register?next=/app");
  }

  const dark = tone === "dark";
  const field = `h-12 w-full border-0 border-b bg-transparent px-0 text-base outline-none transition-colors focus-visible:outline-none ${
    dark ? "border-ink-line text-vellum focus:border-flag" : "border-line-strong text-ink focus:border-flag-ink"
  }`;
  const label = `block text-xs font-medium ${dark ? "text-fog" : "text-graphite"}`;

  return (
    <form id={id} onSubmit={submit} noValidate aria-describedby={error ? `${uid}-err` : undefined} className="w-full">
      <div className="grid grid-cols-2 items-end gap-x-5 gap-y-4 sm:grid-cols-[1.6fr_1fr_0.8fr_auto]">
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor={`${uid}-zip`} className={label}>
            Neighbourhood
          </label>
          <select id={`${uid}-zip`} value={zipcode} onChange={(e) => setZip(e.target.value)} className={`${field} cursor-pointer appearance-none`}>
            {zips.map((z) => (
              <option key={z.zipcode} value={z.zipcode} className="bg-ink text-vellum">
                {z.area} · {z.zipcode}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${uid}-sqft`} className={label}>
            Living area, sq ft
          </label>
          <input
            id={`${uid}-sqft`}
            inputMode="numeric"
            value={sqft}
            onChange={(e) => setSqft(e.target.value.replace(/[^\d]/g, ""))}
            aria-invalid={!!error}
            className={`${field} num`}
          />
        </div>
        <div>
          <label htmlFor={`${uid}-beds`} className={label}>
            Bedrooms
          </label>
          <select id={`${uid}-beds`} value={beds} onChange={(e) => setBeds(e.target.value)} className={`${field} num cursor-pointer appearance-none`}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n} className="bg-ink text-vellum">
                {n}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="group col-span-2 inline-flex h-12 items-center justify-center gap-3 bg-flag px-6 font-semibold text-ink transition-[background-color,transform] duration-200 hover:bg-[#ff5c9d] active:translate-y-px sm:col-span-1"
        >
          Value my home
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1">
            <path d="M2 9h13M10 4l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
      <p id={`${uid}-err`} role="alert" className={`mt-2 min-h-5 text-sm ${dark ? "text-flag" : "text-flag-ink"}`}>
        {error}
      </p>
    </form>
  );
}
