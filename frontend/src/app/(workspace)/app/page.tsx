"use client";

/**
 * AI workspace — CSR. Per-user data and live inference states, so it renders
 * entirely in the browser after the session is confirmed.
 * Left: the field sheet (controlled form with validation). Right: the map
 * where you drive the stake, then the estimate and its comparables.
 */
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { PageHead, StateBlock } from "@/components/app/AppShell";
import { Segmented, Slider, Stepper, Switch } from "@/components/app/Controls";
import { IconBookmark } from "@/components/app/Icons";
import { Button } from "@/components/Button";
import { CompCard } from "@/components/CompCard";
import { FormField } from "@/components/FormField";
import { DRAFT_KEY } from "@/components/landing/QuickEstimate";
import { MapView } from "@/components/MapView";
import { StakeTag } from "@/components/StakeTag";
import market from "@/data/market.snapshot.json";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, type Comparable, type HouseFeatures, type Prediction, type SavedProperty } from "@/lib/api";
import { money, signedMoney } from "@/lib/format";

const ZIPS = [...market.by_zip].sort((a, b) => (a.area ?? "").localeCompare(b.area ?? "") || a.zipcode.localeCompare(b.zipcode));
const zipInfo = (z: string) => market.by_zip.find((r) => r.zipcode === z);

const GRADE: Record<number, string> = {
  1: "Cabin", 3: "Poor", 4: "Low", 5: "Fair", 6: "Low average", 7: "Average", 8: "Good", 9: "Better", 10: "Very good", 11: "Excellent", 12: "Luxury", 13: "Mansion",
};
const gradeName = (g: number) => GRADE[g] ?? GRADE[Math.max(1, g - 1)] ?? "—";

type Text = { sqft_living: string; sqft_lot: string; sqft_basement: string; yr_built: string; yr_renovated: string };

function nearestZip(lat: number, long: number) {
  let best = market.by_zip[0];
  let d = Infinity;
  for (const z of market.by_zip) {
    const dd = (z.lat - lat) ** 2 + ((z.long - long) * 0.67) ** 2;
    if (dd < d) {
      d = dd;
      best = z;
    }
  }
  return best.zipcode;
}

function validate(t: Text) {
  const e: Partial<Record<keyof Text, string>> = {};
  const n = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const living = n(t.sqft_living);
  if (!(living >= 300 && living <= 10000)) e.sqft_living = "Between 300 and 10,000 sq ft.";
  const lot = n(t.sqft_lot);
  if (!(lot >= 500 && lot <= 1_700_000)) e.sqft_lot = "Between 500 and 1,700,000 sq ft.";
  const base = t.sqft_basement.trim() === "" ? 0 : n(t.sqft_basement);
  if (!(base >= 0) || base >= living) e.sqft_basement = "Must be smaller than the living area.";
  const built = n(t.yr_built);
  if (!(built >= 1900 && built <= 2015)) e.yr_built = "The data covers homes built 1900–2015.";
  const reno = t.yr_renovated.trim() === "" ? 0 : n(t.yr_renovated);
  if (reno && !(reno >= built && reno <= 2015)) e.yr_renovated = "After the build year, up to 2015 (or leave empty).";
  return e;
}

export default function WorkspacePage() {
  const { authed } = useAuth();
  const uid = useId();
  const [zipcode, setZipcode] = useState("98115");
  const [stake, setStake] = useState<{ lat: number; long: number } | null>(null);
  const [text, setText] = useState<Text>({ sqft_living: "1960", sqft_lot: "5000", sqft_basement: "0", yr_built: "1975", yr_renovated: "" });
  const [bedrooms, setBedrooms] = useState(3);
  const [bathrooms, setBathrooms] = useState(2);
  const [floors, setFloors] = useState(1);
  const [grade, setGrade] = useState(7);
  const [condition, setCondition] = useState(3);
  const [view, setView] = useState(0);
  const [waterfront, setWaterfront] = useState(false);
  const [touched, setTouched] = useState(false);

  const [pred, setPred] = useState<Prediction | null>(null);
  const [comps, setComps] = useState<Comparable[]>([]);
  const [busy, setBusy] = useState(false);
  const [compsBusy, setCompsBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [lastInput, setLastInput] = useState<HouseFeatures | null>(null);
  const [saveLabel, setSaveLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fly, setFly] = useState<{ lat: number; long: number; zoom?: number; key: string } | undefined>();

  const errors = useMemo(() => (touched ? validate(text) : {}), [touched, text]);
  const setT = (k: keyof Text) => (v: string) => setText((t) => ({ ...t, [k]: v.replace(/[^\d]/g, "") }));

  const changeZip = (z: string) => {
    setZipcode(z);
    setStake(null);
    const info = zipInfo(z);
    if (info) setFly({ lat: info.lat, long: info.long, zoom: 13, key: z + Date.now() });
  };

  const buildInput = useCallback((): HouseFeatures | null => {
    if (Object.keys(validate(text)).length) return null;
    const info = zipInfo(zipcode)!;
    return {
      zipcode,
      lat: +(stake?.lat ?? info.lat).toFixed(5),
      long: +(stake?.long ?? info.long).toFixed(5),
      bedrooms,
      bathrooms,
      sqft_living: Number(text.sqft_living),
      sqft_lot: Number(text.sqft_lot),
      floors,
      waterfront: waterfront ? 1 : 0,
      view,
      condition,
      grade,
      sqft_basement: Number(text.sqft_basement || 0),
      yr_built: Number(text.yr_built),
      yr_renovated: Number(text.yr_renovated || 0),
    };
  }, [text, zipcode, stake, bedrooms, bathrooms, floors, waterfront, view, condition, grade]);

  const run = useCallback(
    async (input: HouseFeatures) => {
      setBusy(true);
      setError(null);
      setComps([]);
      try {
        const p = await authed<Prediction>("/predict", { method: "POST", body: input });
        setPred(p);
        setLastInput(input);
        setSaveLabel(`${p.area ?? input.zipcode} · ${input.sqft_living.toLocaleString()} ft²`);
        if (!stake) setStake({ lat: input.lat, long: input.long });
        setCompsBusy(true);
        authed<Comparable[]>("/comps", {
          query: {
            lat: input.lat, long: input.long, sqft_living: input.sqft_living, bedrooms: input.bedrooms,
            bathrooms: input.bathrooms, grade: input.grade, yr_built: input.yr_built, limit: 6,
          },
        })
          .then(setComps)
          .catch(() => setComps([]))
          .finally(() => setCompsBusy(false));
      } catch (e) {
        setError(e instanceof ApiError ? e : new ApiError(0, "error", String(e)));
      } finally {
        setBusy(false);
      }
    },
    [authed, stake],
  );

  // a draft from the landing page runs as soon as the workspace opens
  useEffect(() => {
    let draft: { zipcode: string; sqft_living: number; bedrooms: number } | null = null;
    try {
      draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {}
    if (!draft || !zipInfo(draft.zipcode)) return;
    const info = zipInfo(draft.zipcode)!;
    setZipcode(draft.zipcode);
    setText((t) => ({ ...t, sqft_living: String(draft!.sqft_living) }));
    setBedrooms(draft.bedrooms);
    setFly({ lat: info.lat, long: info.long, zoom: 13, key: "draft" });
    run({
      zipcode: draft.zipcode, lat: +info.lat.toFixed(5), long: +info.long.toFixed(5), bedrooms: draft.bedrooms, bathrooms: 2,
      sqft_living: draft.sqft_living, sqft_lot: 5000, floors: 1, waterfront: 0, view: 0, condition: 3, grade: 7,
      sqft_basement: 0, yr_built: 1975, yr_renovated: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    const input = buildInput();
    if (input) run(input);
  }

  async function save() {
    if (!pred || !lastInput || !saveLabel.trim()) return;
    setSaving(true);
    try {
      await authed<SavedProperty>("/properties", {
        method: "POST",
        body: { label: saveLabel.trim(), features: lastInput, estimate: pred.price, low: pred.low, high: pred.high, notes: "" },
      });
      setToast("Saved to History.");
    } catch (e) {
      setToast(e instanceof ApiError ? e.message : "Could not save.");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 3500);
    }
  }

  const zipMedianDelta = pred?.zip_median_ppsf ? pred.price_per_sqft - pred.zip_median_ppsf : null;

  return (
    <div>
      <PageHead
        title="Workspace"
        lede="Drop a stake on the map or pick a neighbourhood, describe the house, and get an estimate with its likely range and the nearest comparable sales."
      />
      <div className="grid gap-6 px-5 py-6 sm:px-8 xl:grid-cols-[25rem_1fr]">
        {/* field sheet */}
        <form onSubmit={submit} noValidate aria-labelledby={`${uid}-fs`} className="border border-line bg-raised xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:self-start xl:overflow-y-auto">
          <h2 id={`${uid}-fs`} className="sr-only">
            Field sheet
          </h2>
          <fieldset className="space-y-4 border-b border-line p-5">
            <legend className="float-left mb-3 w-full text-xs font-semibold uppercase tracking-wider text-muted">Location</legend>
            <div className="clear-both">
              <label htmlFor={`${uid}-zip`} className="text-sm font-medium">
                Neighbourhood
              </label>
              <select
                id={`${uid}-zip`}
                value={zipcode}
                onChange={(e) => changeZip(e.target.value)}
                className="mt-1.5 h-11 w-full cursor-pointer border border-line-strong bg-raised px-3 text-base text-text"
              >
                {ZIPS.map((z) => (
                  <option key={z.zipcode} value={z.zipcode}>
                    {z.area} · {z.zipcode}
                  </option>
                ))}
              </select>
              <p className="num mt-1.5 text-xs text-muted">
                {stake ? `Stake at ${stake.lat.toFixed(4)}, ${stake.long.toFixed(4)}` : "Using the neighbourhood centre. Click the map to be exact."}
              </p>
            </div>
          </fieldset>

          <fieldset className="grid grid-cols-2 gap-4 border-b border-line p-5">
            <legend className="float-left mb-3 w-full text-xs font-semibold uppercase tracking-wider text-muted">Structure</legend>
            <FormField className="col-span-2" label="Living area" suffix="ft²" inputMode="numeric" mono value={text.sqft_living} onChange={setT("sqft_living")} error={errors.sqft_living} />
            <Stepper label="Bedrooms" value={bedrooms} min={0} max={10} onChange={setBedrooms} />
            <Stepper label="Bathrooms" value={bathrooms} min={0.5} max={8} step={0.25} onChange={setBathrooms} />
            <Segmented label="Floors" value={floors} onChange={setFloors} options={[1, 1.5, 2, 2.5, 3].map((v) => ({ value: v, label: String(v) }))} />
            <FormField label="Basement" suffix="ft²" inputMode="numeric" mono value={text.sqft_basement} onChange={setT("sqft_basement")} error={errors.sqft_basement} />
            <FormField className="col-span-2" label="Lot size" suffix="ft²" inputMode="numeric" mono value={text.sqft_lot} onChange={setT("sqft_lot")} error={errors.sqft_lot} />
          </fieldset>

          <fieldset className="space-y-5 border-b border-line p-5">
            <legend className="float-left mb-3 w-full text-xs font-semibold uppercase tracking-wider text-muted">Quality</legend>
            <div className="clear-both">
              <Slider label="Build grade" value={grade} min={1} max={13} onChange={setGrade} ends={["Cabin", "Mansion"]} describe={gradeName} />
            </div>
            <Segmented
              label="Condition"
              value={condition}
              onChange={setCondition}
              options={[
                { value: 1, label: "Poor" },
                { value: 2, label: "Fair" },
                { value: 3, label: "Avg" },
                { value: 4, label: "Good" },
                { value: 5, label: "Great" },
              ]}
            />
            <Segmented label="View" value={view} onChange={setView} options={[0, 1, 2, 3, 4].map((v) => ({ value: v, label: v === 0 ? "None" : String(v) }))} hint="How good the view is, 0 (none) to 4 (excellent)." />
            <Switch label="Waterfront" checked={waterfront} onChange={setWaterfront} hint="The lot touches a lake or the Sound." />
          </fieldset>

          <fieldset className="grid grid-cols-2 gap-4 p-5">
            <legend className="float-left mb-3 w-full text-xs font-semibold uppercase tracking-wider text-muted">Age</legend>
            <FormField label="Year built" inputMode="numeric" mono value={text.yr_built} onChange={setT("yr_built")} error={errors.yr_built} />
            <FormField label="Year renovated" inputMode="numeric" mono value={text.yr_renovated} onChange={setT("yr_renovated")} error={errors.yr_renovated} hint="Leave empty if never." />
          </fieldset>

          <div className="sticky bottom-0 border-t border-line bg-raised p-5">
            <Button type="submit" loading={busy} className="w-full">
              {pred ? "Re-run the estimate" : "Estimate this home"}
            </Button>
            {touched && Object.keys(errors).length > 0 && (
              <p role="alert" className="mt-2 text-xs text-apwa-red">
                Fix the highlighted fields first.
              </p>
            )}
          </div>
        </form>

        {/* map + results */}
        <div className="min-w-0 space-y-6">
          <div className="h-[clamp(22rem,52vh,34rem)]">
            <MapView
              subject={stake}
              comps={comps}
              activeComp={active}
              onHoverComp={setActive}
              flyTo={fly}
              onPick={(p) => {
                setStake(p);
                setZipcode(nearestZip(p.lat, p.long));
              }}
            />
          </div>

          <section aria-labelledby={`${uid}-res`} aria-busy={busy}>
            <h2 id={`${uid}-res`} className="sr-only">
              Estimate
            </h2>
            {error ? (
              <StateBlock
                kind="error"
                title="The estimate didn't come through."
                body={error.message}
                action={
                  <Button variant="secondary" size="sm" onClick={() => lastInput && run(lastInput)} disabled={!lastInput && !buildInput()}>
                    Try again
                  </Button>
                }
              />
            ) : busy && !pred ? (
              <StateBlock kind="loading" title="Driving the stake…" body="Running the model and searching for comparable sales." />
            ) : !pred ? (
              <StateBlock kind="empty" title="No estimate yet." body="Describe the house in the field sheet and press Estimate. Your estimates are saved to History automatically." />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={pred.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  className={`grid gap-4 lg:grid-cols-[minmax(17rem,22rem)_1fr] ${busy ? "opacity-60" : ""}`}
                >
                  <StakeTag
                    price={pred.price}
                    low={pred.low}
                    high={pred.high}
                    coverage={pred.confidence}
                    title={`Estimated value · ${pred.area ?? lastInput?.zipcode}`}
                    meta={
                      <dl className="num grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-xs text-muted" style={{ fontFamily: "var(--font-sans)" }}>Per ft²</dt>
                          <dd>{money(pred.price_per_sqft)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted" style={{ fontFamily: "var(--font-sans)" }}>Zip median per ft²</dt>
                          <dd>
                            {money(pred.zip_median_ppsf)}
                            {zipMedianDelta != null && (
                              <span className={`ml-1.5 text-xs ${zipMedianDelta >= 0 ? "text-link" : "text-accent-text"}`}>
                                {zipMedianDelta >= 0 ? "+" : "−"}
                                {Math.abs(Math.round((zipMedianDelta / pred.zip_median_ppsf!) * 100))}%
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    }
                  />
                  <div className="flex flex-col gap-4">
                    <div className="border border-line bg-raised p-5">
                      <h3 className="font-semibold">What would move the number</h3>
                      <p className="mt-1 text-sm text-muted">The model re-run with one thing changed.</p>
                      <ul className="mt-4 grid gap-x-6 sm:grid-cols-2">
                        {pred.drivers.map((d) => (
                          <li key={d.key} className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm">
                            <span>{d.label}</span>
                            <span className={`num ${d.delta >= 0 ? "text-link" : "text-accent-text"}`}>{signedMoney(d.delta)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex flex-wrap items-end gap-3 border border-line bg-raised p-5">
                      <div className="min-w-[14rem] flex-1">
                        <FormField label="Save as" value={saveLabel} onChange={setSaveLabel} />
                      </div>
                      <Button variant="secondary" onClick={save} loading={saving} disabled={!saveLabel.trim()}>
                        <IconBookmark className="h-4 w-4" /> Save home
                      </Button>
                      <p className="w-full text-xs text-muted">
                        Model v{pred.model_version} · {pred.algorithm}.{" "}
                        <Link href="/app/metrics" className="text-link underline">
                          How accurate is it?
                        </Link>
                      </p>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}
          </section>

          {pred && (
            <section aria-labelledby={`${uid}-comps`}>
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 id={`${uid}-comps`} className="title text-xl">
                  Comparable sales
                </h2>
                <p className="text-sm text-muted">Within 3 km, ranked by similarity</p>
              </div>
              {compsBusy ? (
                <StateBlock kind="loading" title="Searching nearby sales…" />
              ) : comps.length === 0 ? (
                <StateBlock kind="empty" title="No comparable sales within 3 km." body="Rural lots can be far from recorded sales. Try a stake closer to a town centre." />
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                  {comps.map((c, i) => (
                    <li key={c.id}>
                      <CompCard comp={c} estimate={pred.price} rank={i + 1} active={active === c.id} onHover={setActive} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
      <div aria-live="polite" className="pointer-events-none fixed bottom-20 left-1/2 z-40 -translate-x-1/2 lg:bottom-6">
        {toast && <p className="bg-ink px-4 py-2.5 text-sm text-vellum shadow-lg">{toast}</p>}
      </div>
    </div>
  );
}
