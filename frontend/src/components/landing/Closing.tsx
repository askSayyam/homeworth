"use client";

/** Proof title block, the closing call to action over the finished house,
 * and the drawing-sheet footer with the group's names. */
import Link from "next/link";
import { useEffect, useRef } from "react";
import { StakeMark } from "@/components/StakeMark";
import { TitleBlock } from "@/components/TitleBlock";
import type { MetricsDoc } from "@/lib/api";
import { count, dateShort, moneyShort } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/gsap";
import { site } from "@/site.config";
import { QuickEstimate } from "./QuickEstimate";
import { drawScene } from "./hero/scene";

export function Proof({ m }: { m: MetricsDoc }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      gsap.from(root.current!.querySelectorAll("dl > div"), {
        opacity: 0,
        y: 12,
        stagger: 0.04,
        duration: 0.8,
        scrollTrigger: { trigger: root.current, start: "top 65%" },
      });
    },
    { scope: root },
  );
  return (
    <section ref={root} aria-labelledby="proof-title" className="theme-light bg-paper px-5 py-28 text-ink sm:px-8 lg:py-36">
      <div className="mx-auto grid max-w-[1400px] gap-12 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <div>
          <h2 id="proof-title" className="display text-[length:var(--text-title)]">
            Checked on homes it never saw.
          </h2>
          <p className="prose-measure mt-6 text-lg leading-relaxed text-graphite">
            One in five sales was locked away before training. These are the scores on that held-out set, recomputed by our own
            evaluation code every time the model is retrained.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <Link href="/model" className="font-semibold text-chalk-ink underline">
              Read the method
            </Link>
            <Link href="/leaderboard" className="font-semibold text-chalk-ink underline">
              See every model we trained
            </Link>
          </div>
        </div>
        <TitleBlock
          cells={[
            { k: "R² · variance explained", v: m.metrics.r2.toFixed(3), strong: true, span: 2 },
            { k: "MAE · typical miss", v: moneyShort(m.metrics.mae), strong: true, span: 2 },
            { k: "RMSE", v: moneyShort(m.metrics.rmse), strong: true, span: 2 },
            { k: "Model", v: `v${m.version} · ${m.algorithm}`, span: 2 },
            { k: "Test homes", v: count(m.test_rows) },
            { k: "Median error", v: `${(m.metrics.mape * 100).toFixed(1)}% MAPE` },
            { k: "5-fold CV R²", v: m.cv.cv_r2.toFixed(3) },
            { k: "Trained", v: dateShort(m.created_at) },
            { k: "Data", v: "King County sales, May 2014 – May 2015", span: 3 },
            { k: "Range coverage", v: `${Math.round(m.metrics.interval_coverage * 100)}% of test prices inside the range`, span: 3 },
          ]}
        />
      </div>
    </section>
  );
}

export function DuskPlate() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const paint = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = w * dpr;
      c.height = h * dpr;
      const ctx = c.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, w, h, 1, 1.3);
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
}

export function Close() {
  return (
    <section aria-labelledby="close-title" className="relative overflow-hidden bg-ink text-vellum">
      <div className="relative h-[min(100dvh,56rem)]">
        <DuskPlate />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(18,22,20,.92)_0%,rgba(18,22,20,.4)_45%,rgba(18,22,20,0)_70%),linear-gradient(0deg,rgba(18,22,20,.95)_0%,rgba(18,22,20,0)_45%)]" />
        <div className="relative mx-auto flex h-full max-w-[1400px] flex-col justify-between px-5 pb-10 pt-24 sm:px-8">
          <h2 id="close-title" className="display max-w-[14ch] text-[length:var(--text-display)]">
            Drive your stake.
          </h2>
          <div className="max-w-[60rem]">
            <p className="mb-5 max-w-[36rem] text-lg leading-relaxed text-fog">
              Pick the neighbourhood, give the size, and the workspace opens with your estimate, its range, and the sales around it.
            </p>
            <QuickEstimate id="close-estimate" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="bg-ink px-5 pb-8 pt-4 text-vellum sm:px-8">
      <div className="mx-auto max-w-[1400px]">
        <TitleBlock
          tone="dark"
          cells={[
            {
              k: "Project",
              v: (
                <span className="flex items-center gap-2 font-semibold">
                  <StakeMark className="h-5 w-5" /> HomeWorth
                </span>
              ),
              span: 2,
            },
            { k: "Course", v: site.course, span: 2 },
            { k: "Instructors", v: site.instructors, span: 2 },
            ...site.group.map((g) => ({ k: g.roll, v: g.name, span: 2 as const })),
            { k: "Data", v: site.dataset, span: 3 },
            { k: "Map", v: "OpenFreeMap · © OpenStreetMap contributors", span: 3 },
          ]}
        />
        <p className="mt-6 text-xs text-fog">
          Estimates are statistical, built on 2014–15 sale prices, and are not an appraisal.
        </p>
      </div>
    </footer>
  );
}
