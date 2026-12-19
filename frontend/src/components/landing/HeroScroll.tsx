"use client";

/**
 * Hero: a pinned, scroll-scrubbed build of one home, from staked lot at dawn
 * to lit house at dusk. Scroll position drives the frame (canvas), the
 * survey callouts that attach to the house as each model feature becomes
 * visible, and the valuation that lands as the windows light.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import example from "@/data/example-home.json";
import metrics from "@/data/metrics.snapshot.json";
import { DimensionLine } from "@/components/DimensionLine";
import { lockScroll } from "@/components/SmoothScroll";
import { nearestFrame, PHONE_MAX, useFrameSequence, type FrameManifest } from "@/hooks/useFrameSequence";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { count, money, moneyShort, num } from "@/lib/format";
import { gsap, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";
import { Loader } from "./Loader";
import { QuickEstimate } from "./QuickEstimate";
import { anchors as sceneAnchors, drawScene, type Anchors, type Pt } from "./hero/scene";

const STAGES: [number, string][] = [
  [0, "Lot staked"],
  [0.12, "Slab poured"],
  [0.24, "Framing"],
  [0.6, "Sheathed and clad"],
  [0.74, "Glazed"],
  [0.86, "Handed over"],
];

/** stage labels timed to the generated video (five ~3 s clips, one per stage) */
const VIDEO_STAGES: [number, string][] = [
  [0, "Lot staked"],
  [0.05, "Slab poured"],
  [0.2, "Framing"],
  [0.4, "Sheathed and clad"],
  [0.6, "Glazed"],
  [0.8, "Handed over"],
];

function distanceKm(lat: number, lon: number) {
  const R = 6371;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat - 47.6062);
  const dLon = toR(lon + 122.3321);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat)) * Math.cos(toR(47.6062)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

type Cover = { s: number; ox: number; oy: number };
const cover = (fw: number, fh: number, vw: number, vh: number): Cover => {
  const s = Math.max(vw / fw, vh / fh);
  return { s, ox: (vw - fw * s) / 2, oy: (vh - fh * s) / 2 };
};

/**
 * Where the video frame goes. Wide screens: cover the viewport. Phones: a
 * 16:9 frame covering a tall screen would crop the house to its middle, so
 * instead the frame is sized to the house (which spans about x 0.34–0.87 of
 * the frame, centred near 0.605, 0.55) and placed above the form.
 */
const fit = (fw: number, fh: number, vw: number, vh: number): Cover => {
  if (vw >= PHONE_MAX) return cover(fw, fh, vw, vh);
  const s = vw / (0.62 * fw);
  return { s, ox: vw / 2 - 0.605 * fw * s, oy: vh * 0.42 - 0.55 * fh * s };
};

const INK = "#121614";

/** manifest anchors are normalised frame coordinates (0..1) */
function frameAnchors(m: FrameManifest & { anchors?: Record<string, number[] | number[][]> }, vw: number, vh: number): Anchors | null {
  const a = m.anchors;
  if (!a) return null;
  const c = fit(m.width, m.height, vw, vh);
  const map = ([x, y]: number[]): Pt => ({ x: c.ox + x * m.width * c.s, y: c.oy + y * m.height * c.s });
  return {
    stakes: (a.stakes as number[][]).map(map),
    area: [(a.area as number[][])[0], (a.area as number[][])[1]].map(map) as [Pt, Pt],
    height: [(a.height as number[][])[0], (a.height as number[][])[1]].map(map) as [Pt, Pt],
    roof: map(a.roof as number[]),
    stake: map(a.stake as number[]),
  };
}

export function HeroScroll() {
  const section = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagValue = useRef<HTMLSpanElement>(null);
  const stageRef = useRef<HTMLSpanElement>(null);
  const seq = useFrameSequence();
  const reduced = useReducedMotion();
  const [vp, setVp] = useState<{ w: number; h: number } | null>(null);
  const [loaderGone, setLoaderGone] = useState(false);
  const target = useRef(0);
  const shown = useRef(0);
  const visible = useRef(true);

  const f = example.features;
  const km = distanceKm(f.lat, f.long);

  /* viewport + canvas sizing */
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setVp((old) => (old && old.w === w && Math.abs(old.h - h) < 120 ? old : { w, h }));
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !vp) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(vp.w * dpr);
    c.height = Math.round(vp.h * dpr);
  }, [vp]);

  useEffect(() => {
    lockScroll(!loaderGone && !reduced);
    return () => lockScroll(false);
  }, [loaderGone, reduced]);

  /* anchors for the callouts and the loader parcel */
  const anchors = useMemo<Anchors | null>(() => {
    if (!vp) return null;
    if (seq.mode === "frames" && seq.manifest) return frameAnchors(seq.manifest, vp.w, vp.h) ?? sceneAnchors(vp.w, vp.h);
    return sceneAnchors(vp.w, vp.h);
  }, [vp, seq.mode, seq.manifest]);

  /* render loop: eases the drawn frame toward the scroll position */
  const draw = useCallback(
    (time: number) => {
      const c = canvasRef.current;
      if (!c || !vp) return;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const dpr = c.width / vp.w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const p = shown.current;
      if (seq.mode === "frames" && seq.manifest) {
        const i = Math.round(p * (seq.manifest.count - 1));
        const img = nearestFrame(seq.frames.current ?? [], i);
        if (img) {
          const k = fit(img.naturalWidth, img.naturalHeight, vp.w, vp.h);
          const w = img.naturalWidth * k.s;
          const h = img.naturalHeight * k.s;
          if (vp.w < PHONE_MAX) {
            // the frame is shorter than the screen: fill around it with the
            // page colour and fade its top and bottom edges into it
            ctx.fillStyle = INK;
            ctx.fillRect(0, 0, vp.w, vp.h);
            ctx.drawImage(img, k.ox, k.oy, w, h);
            const feather = Math.min(56, h * 0.18);
            const top = ctx.createLinearGradient(0, k.oy, 0, k.oy + feather);
            top.addColorStop(0, INK);
            top.addColorStop(1, "rgba(18,22,20,0)");
            ctx.fillStyle = top;
            ctx.fillRect(0, k.oy - 1, vp.w, feather + 1);
            const bottom = ctx.createLinearGradient(0, k.oy + h - feather, 0, k.oy + h);
            bottom.addColorStop(0, "rgba(18,22,20,0)");
            bottom.addColorStop(1, INK);
            ctx.fillStyle = bottom;
            ctx.fillRect(0, k.oy + h - feather, vp.w, feather + 1);
          } else {
            ctx.drawImage(img, k.ox, k.oy, w, h);
          }
        }
      } else {
        drawScene(ctx, vp.w, vp.h, p, time / 1000);
      }
    },
    [vp, seq.mode, seq.manifest, seq.frames],
  );

  useEffect(() => {
    if (!vp) return;
    if (reduced) {
      shown.current = 1;
      draw(0);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting));
    if (section.current) io.observe(section.current);
    const loop = (t: number) => {
      shown.current += (target.current - shown.current) * 0.14;
      if (visible.current) draw(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [vp, draw, reduced]);

  /* scroll choreography */
  useGSAP(
    () => {
      if (!vp || reduced || !section.current) return;
      const q = gsap.utils.selector(section);
      gsap.set(q("[data-draw]"), { strokeDasharray: 1, strokeDashoffset: 1 });
      gsap.set(q("[data-label]"), { opacity: 0 });
      gsap.set(q("[data-tag]"), { clipPath: "inset(0 0 100% 0)" });

      const counter = { v: example.price * 0.36 };
      const tl = gsap.timeline({ defaults: { ease: "none" } });
      tl.to(q("[data-headline]"), { yPercent: -18, opacity: 0, duration: 0.1 }, 0.03);

      const callout = (name: string, at: number) => {
        tl.to(q(`[data-callout="${name}"] [data-draw]`), { strokeDashoffset: 0, duration: 0.07, stagger: 0.01 }, at);
        tl.to(q(`[data-callout="${name}"] [data-label]`), { opacity: 1, duration: 0.04 }, at + 0.05);
      };
      callout("area", 0.17);
      callout("height", 0.44);
      callout("roof", 0.56);
      callout("stake", 0.66);
      tl.to(q("[data-callout]"), { opacity: 0, duration: 0.05 }, 0.82);

      tl.to(q("[data-tag]"), { clipPath: "inset(0 0 0% 0)", duration: 0.07, ease: "power2.out" }, 0.76);
      tl.to(
        counter,
        {
          v: example.price,
          duration: 0.2,
          ease: "power1.out",
          onUpdate: () => {
            if (tagValue.current) tagValue.current.textContent = money(Math.round(counter.v / 1000) * 1000);
          },
        },
        0.76,
      );
      tl.to({}, { duration: 0.04 }, 0.96);

      ScrollTrigger.create({
        trigger: section.current,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.6,
        animation: tl,
        onUpdate: (self) => {
          target.current = self.progress;
          const stages = seq.mode === "frames" ? VIDEO_STAGES : STAGES;
          const stage = [...stages].reverse().find(([at]) => self.progress >= at);
          if (stageRef.current && stage) stageRef.current.textContent = stage[1];
        },
      });
    },
    { dependencies: [vp, reduced, anchors, seq.mode], scope: section, revertOnUpdate: true },
  );

  /* headline entrance once the loader has lifted */
  useGSAP(
    () => {
      if (!loaderGone || !section.current) return;
      const h1 = section.current.querySelector("h1");
      if (!h1) return;
      const split = SplitText.create(h1, { type: "lines", mask: "lines", linesClass: "line-mask-inner" });
      // drop the clipping masks once the lines have landed, so wide glyphs are never cut
      gsap.from(split.lines, { yPercent: 110, duration: 1.2, stagger: 0.09, ease: "expo.out", onComplete: () => split.revert() });
      gsap.from(section.current.querySelectorAll("[data-intro]"), { y: 18, opacity: 0, duration: 1, stagger: 0.08, delay: 0.35, ease: "expo.out" });
      return () => split.revert();
    },
    { dependencies: [loaderGone], scope: section },
  );

  const ready = seq.mode !== "loading";
  // on phones the roof and stake labels run toward the right edge instead of
  // sideways off the screen
  const narrow = !!vp && vp.w < PHONE_MAX;
  const edge = (vp?.w ?? 0) - 12;
  const coverage = metrics.metrics.interval_coverage;

  return (
    <section ref={section} aria-label="HomeWorth introduction" className={reduced ? "relative h-dvh" : "relative h-[340vh] sm:h-[420vh]"}>
      {!loaderGone && !reduced && (
        <Loader progress={seq.progress} stakes={anchors?.stakes ?? []} ready={ready && !!anchors} onDone={() => setLoaderGone(true)} />
      )}

      <div className="sticky top-0 h-dvh overflow-hidden bg-ink text-vellum">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />
        {/* legibility veil for the text column and the form */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(18,22,20,.82)_0%,rgba(18,22,20,.35)_38%,rgba(18,22,20,0)_60%)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-[linear-gradient(0deg,rgba(18,22,20,.92),rgba(18,22,20,0))]" />

        {/* survey callouts */}
        {anchors && !reduced && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full text-vellum" aria-hidden>
            <DimensionLine data-callout="area" a={anchors.area[0]} b={anchors.area[1]} label={`${count(f.sqft_living)} ft²`} sub="living area" labelSide="below" size={narrow ? 11 : 13} />
            <DimensionLine data-callout="height" a={anchors.height[0]} b={anchors.height[1]} label={`${f.floors} floors · grade ${f.grade}/13`} labelSide="below" size={narrow ? 10 : 13} />
            {narrow ? (
              <g data-callout="roof" stroke="currentColor" fill="none">
                <line data-draw x1={anchors.roof.x} y1={anchors.roof.y} x2={anchors.roof.x + 40} y2={anchors.roof.y - 50} pathLength={1} />
                <line data-draw x1={anchors.roof.x + 40} y1={anchors.roof.y - 50} x2={edge} y2={anchors.roof.y - 50} pathLength={1} />
                <text data-label x={edge} y={anchors.roof.y - 58} textAnchor="end" fill="currentColor" stroke="none" className="num" fontSize={11}>
                  Built {f.yr_built} · {f.bedrooms} bed · {f.bathrooms} bath
                </text>
              </g>
            ) : (
              <g data-callout="roof" stroke="currentColor" fill="none">
                <line data-draw x1={anchors.roof.x} y1={anchors.roof.y} x2={anchors.roof.x - 70} y2={anchors.roof.y - 70} pathLength={1} />
                <line data-draw x1={anchors.roof.x - 70} y1={anchors.roof.y - 70} x2={anchors.roof.x - 210} y2={anchors.roof.y - 70} pathLength={1} />
                <text data-label x={anchors.roof.x - 210} y={anchors.roof.y - 80} fill="currentColor" stroke="none" className="num" fontSize={13}>
                  Built {f.yr_built} · {f.bedrooms} bed · {f.bathrooms} bath
                </text>
              </g>
            )}
            <g data-callout="stake" stroke="#ff3e8a" fill="none">
              <circle data-draw cx={anchors.stake.x} cy={anchors.stake.y} r={narrow ? 10 : 14} pathLength={1} />
              {narrow ? (
                <>
                  <line data-draw x1={anchors.stake.x + 8} y1={anchors.stake.y + 7} x2={anchors.stake.x + 30} y2={anchors.stake.y + 36} pathLength={1} />
                  <text data-label x={edge} y={anchors.stake.y + 50} textAnchor="end" fill="#ff3e8a" stroke="none" className="num" fontSize={11}>
                    {f.lat.toFixed(4)}° N, {Math.abs(f.long).toFixed(4)}° W
                  </text>
                  <text data-label x={edge} y={anchors.stake.y + 66} textAnchor="end" fill="#eef0ec" stroke="none" fontSize={11} opacity={0.75}>
                    {num(km, 1)} km to downtown Seattle · {example.area}
                  </text>
                </>
              ) : (
                <>
                  <line data-draw x1={anchors.stake.x + 14} y1={anchors.stake.y + 6} x2={anchors.stake.x + 70} y2={anchors.stake.y + 46} pathLength={1} />
                  <text data-label x={anchors.stake.x + 76} y={anchors.stake.y + 50} fill="#ff3e8a" stroke="none" className="num" fontSize={13}>
                    {f.lat.toFixed(4)}° N, {Math.abs(f.long).toFixed(4)}° W
                  </text>
                  <text data-label x={anchors.stake.x + 76} y={anchors.stake.y + 68} fill="#eef0ec" stroke="none" fontSize={12} opacity={0.75}>
                    {num(km, 1)} km to downtown Seattle · {example.area}
                  </text>
                </>
              )}
            </g>
          </svg>
        )}

        <div className="relative mx-auto flex h-full max-w-[1400px] flex-col justify-between px-5 pb-5 pt-28 sm:px-8 sm:pb-8 sm:pt-36">
          <div className="relative">
            <div data-headline className="max-w-[54rem]">
              <h1 className="display text-[length:var(--text-display)] text-vellum">Every home starts as a measurement.</h1>
              <p data-intro className="prose-measure mt-6 max-w-[30rem] text-lg leading-relaxed text-fog">
                HomeWorth values King County homes from {count(metrics.pipeline.clean.rows_after)} real sales, a gradient-boosted model, and
                the comparable homes standing around yours.
              </p>
            </div>

            {/* the valuation, landing as the lights come on */}
            <div
              data-tag
              style={reduced ? undefined : { clipPath: "inset(0 0 100% 0)" }}
              className={`absolute left-0 top-0 w-[min(25rem,100%)] border border-ink-line bg-ink/80 p-5 backdrop-blur-md sm:p-6 ${reduced ? "relative mt-8" : ""}`}
            >
              <div className="flex items-center justify-between gap-4 text-sm text-fog">
                <span>Estimate for this home</span>
                <span className="num text-xs">v{example.model_version}</span>
              </div>
              <span ref={tagValue} className="num mt-3 block text-[clamp(2.2rem,4vw,3.2rem)] font-medium leading-none tracking-tight text-vellum">
                {money(Math.round(example.price / 1000) * 1000)}
              </span>
              <div className="mt-5" aria-label={`Range ${money(example.low)} to ${money(example.high)}`}>
                <svg viewBox="0 0 300 18" className="h-[18px] w-full text-flag" preserveAspectRatio="none" aria-hidden>
                  <line x1="2" y1="9" x2="298" y2="9" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
                  <line x1="-3" y1="15" x2="7" y2="3" stroke="currentColor" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
                  <line x1="293" y1="15" x2="303" y2="3" stroke="currentColor" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
                </svg>
                <div className="num mt-1.5 flex justify-between text-sm text-vellum">
                  <span>{moneyShort(example.low)}</span>
                  <span>{moneyShort(example.high)}</span>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-fog">
                The range held the true price for {Math.round(coverage * 100)}% of the {count(metrics.test_rows)} test homes. Illustrative home in{" "}
                {example.area}, {f.zipcode}.
              </p>
            </div>
          </div>

          <div data-intro className="relative">
            <div className="mb-4 flex items-center justify-between gap-4 text-sm text-fog">
              <p>Start with three facts. The model fills in the rest.</p>
              {!reduced && (
                <p className="hidden items-center gap-2 sm:flex" aria-hidden>
                  <span className="inline-block h-2 w-2 bg-flag" />
                  <span ref={stageRef} className="num text-xs uppercase tracking-wider">
                    Lot staked
                  </span>
                </p>
              )}
            </div>
            <QuickEstimate id="hero-estimate" />
          </div>
        </div>
      </div>
    </section>
  );
}
