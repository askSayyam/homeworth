"use client";

/**
 * "Five stages between a CSV and a price": a pinned horizontal run through
 * the pipeline as pages of a surveyor's field book. Every figure is the real
 * output of backend/pipeline, read from the snapshot at build time. On narrow
 * screens the pages simply stack.
 */
import { useRef } from "react";
import type { MetricsDoc } from "@/lib/api";
import { count, moneyShort } from "@/lib/format";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";

type Props = { m: MetricsDoc };

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-concrete py-2.5">
      <dt className="text-graphite">{k}</dt>
      <dd className={`num ${strong ? "font-semibold text-ink" : "text-ink"}`}>{v}</dd>
    </div>
  );
}

export function FieldBook({ m }: Props) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const { gather, clean, features } = m.pipeline;
  const lb = [...m.leaderboard].sort((a, b) => b.cv_rmse - a.cv_rmse);
  const maxRmse = Math.max(...lb.map((r) => r.cv_rmse));
  const drops = [
    { label: "Accepted rows", n: clean.rows_before },
    { label: "Repeat sales", n: -clean.repeat_sales_removed },
    { label: "Bedroom typos", n: -clean.outliers_bedroom_rule },
    { label: "IQR outliers", n: -clean.outliers_iqr },
  ];
  const scatter = m.charts.scatter.slice(0, 260);
  const maxP = 2_000_000;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        const el = track.current!;
        const distance = () => el.scrollWidth - window.innerWidth;
        const tween = gsap.to(el, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: () => `+=${distance()}`,
            pin: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        });
        // each page's figure plays as the page reaches the middle
        gsap.utils.toArray<HTMLElement>("[data-page]").forEach((page) => {
          const tl = gsap.timeline({
            scrollTrigger: { trigger: page, containerAnimation: tween, start: "left 70%", end: "left 20%", scrub: 0.6 },
          });
          tl.from(page.querySelectorAll("[data-grow]"), { scaleX: 0, transformOrigin: "left center", stagger: 0.08, ease: "power2.out" }, 0)
            .from(page.querySelectorAll("[data-pop]"), { opacity: 0, scale: 0.2, transformOrigin: "center", stagger: { each: 0.004, from: "random" } }, 0)
            .from(page.querySelectorAll("[data-fade]"), { opacity: 0, y: 14, stagger: 0.06 }, 0.1);
        });
      });
      mm.add("(max-width: 1023px), (prefers-reduced-motion: reduce)", () => {
        ScrollTrigger.refresh();
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  const pages = [
    {
      n: "1",
      title: "Gather",
      line: `${count(gather.rows_read)} sales pulled through the Kaggle API, each checked against a Pydantic schema. ${gather.rows_rejected} failed and were logged.`,
      rows: [
        ["Rows read", count(gather.rows_read)],
        ["Columns", String(gather.columns)],
        ["Rejected at the gate", String(gather.rows_rejected)],
      ],
      figure: (
        <svg viewBox="0 0 300 150" className="w-full" aria-hidden>
          {Array.from({ length: 30 * 12 }, (_, i) => {
            const bad = [37, 61, 118, 142, 199, 233, 251, 288, 301, 340].includes(i);
            const x = 6 + (i % 30) * 9.8;
            const y = 8 + Math.floor(i / 30) * 11.6;
            return bad ? (
              <g key={i} data-pop stroke="#b80f59" strokeWidth="1.6">
                <line x1={x - 3} y1={y - 3} x2={x + 3} y2={y + 3} />
                <line x1={x + 3} y1={y - 3} x2={x - 3} y2={y + 3} />
              </g>
            ) : (
              <circle key={i} data-pop cx={x} cy={y} r={2.1} fill="#121614" opacity={0.75} />
            );
          })}
        </svg>
      ),
    },
    {
      n: "2",
      title: "Clean",
      line: "Duplicates and repeat sales out, 11-bedroom typos out, then the IQR rule on log price and log area. Nothing imputed: no field was missing.",
      rows: [
        ["Rows before", count(clean.rows_before)],
        ["Duplicates removed", count(clean.exact_duplicates_removed + clean.repeat_sales_removed)],
        ["Outliers removed", count(clean.outliers_removed)],
        ["Rows after", count(clean.rows_after)],
      ],
      figure: (
        <div className="space-y-3" aria-hidden>
          {drops.map((d, i) => {
            const w = i === 0 ? 100 : Math.max(1.5, (Math.abs(d.n) / clean.rows_before) * 100 * 12);
            return (
              <div key={d.label} className="grid grid-cols-[8.5rem_1fr_4.5rem] items-center gap-3 text-sm">
                <span className="text-graphite">{d.label}</span>
                <span className="h-3 bg-concrete">
                  <span data-grow className={`block h-full ${i === 0 ? "bg-ink" : "bg-flag"}`} style={{ width: `${Math.min(100, w)}%` }} />
                </span>
                <span className="num text-right">{d.n > 0 ? count(d.n) : `−${count(-d.n)}`}</span>
              </div>
            );
          })}
          <p className="text-xs text-graphite">Removal bars drawn at 12× so small counts stay visible.</p>
        </div>
      ),
    },
    {
      n: "3",
      title: "Engineer",
      line: `Five features derived, the zipcode one-hot encoded, sizes scaled, lot size logged. Fitted on the training split only and saved with joblib.`,
      rows: [
        ["Input columns", String(features.input_features)],
        ["Model features", String(features.model_features)],
        ["Train / test", `${count(features.train_rows)} / ${count(features.test_rows)}`],
      ],
      figure: (
        <svg viewBox="0 0 300 150" className="w-full" aria-hidden>
          {Array.from({ length: features.model_features }, (_, i) => {
            const zip = i >= features.model_features - features.zipcodes;
            const engineered = i >= 11 && i < 16;
            const x = 6 + (i % 22) * 13.4;
            const y = 10 + Math.floor(i / 22) * 32;
            return (
              <rect
                key={i}
                data-pop
                x={x}
                y={y}
                width={10}
                height={24}
                fill={zip ? "#d7e3ff" : engineered ? "#ff3e8a" : "#121614"}
                stroke={zip ? "#1d4fcf" : "none"}
                strokeWidth={0.8}
              />
            );
          })}
        </svg>
      ),
      legend: [
        ["#121614", "original"],
        ["#ff3e8a", "engineered"],
        ["#d7e3ff", "zipcode one-hot"],
      ],
    },
    {
      n: "4",
      title: "Model",
      line: "Three regressors raced under 5-fold cross-validation. The lowest error won, and two quantile models learned the price range.",
      rows: lb.map((r) => [r.algorithm, `${moneyShort(r.cv_rmse)} RMSE`]),
      figure: (
        <div className="space-y-4" aria-hidden>
          {lb.map((r) => {
            const win = r.algorithm === m.algorithm;
            return (
              <div key={r.algorithm}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className={win ? "font-semibold" : "text-graphite"}>{r.algorithm}</span>
                  <span className="num">R² {r.cv_r2.toFixed(3)}</span>
                </div>
                <div className="h-4 bg-concrete">
                  <div data-grow className={`h-full ${win ? "bg-flag" : "bg-ink"}`} style={{ width: `${(r.cv_rmse / maxRmse) * 100}%` }} />
                </div>
              </div>
            );
          })}
          <p className="text-xs text-graphite">Bar length: cross-validated RMSE. Shorter is better.</p>
        </div>
      ),
    },
    {
      n: "5",
      title: "Evaluate",
      line: `Scored on ${count(m.test_rows)} homes the model never saw during training or selection.`,
      rows: [
        ["R²", m.metrics.r2.toFixed(3)],
        ["MAE", moneyShort(m.metrics.mae)],
        ["RMSE", moneyShort(m.metrics.rmse)],
      ],
      figure: (
        <svg viewBox="0 0 300 160" className="w-full" aria-hidden>
          <line x1="0" y1="160" x2="300" y2="0" stroke="#ff3e8a" strokeWidth="1.4" strokeDasharray="5 4" />
          {scatter.map((s, i) => (
            <circle
              key={i}
              data-pop
              cx={(Math.min(s.actual, maxP) / maxP) * 300}
              cy={160 - (Math.min(s.predicted, maxP) / maxP) * 160}
              r={1.9}
              fill="#1d4fcf"
              opacity={0.55}
            />
          ))}
        </svg>
      ),
    },
  ];

  return (
    <section ref={root} aria-labelledby="fieldbook-title" className="theme-light relative overflow-hidden bg-vellum text-ink lg:h-dvh">
      <div ref={track} className="flex flex-col gap-0 lg:h-full lg:w-max lg:flex-row lg:items-stretch">
        <div className="flex flex-col justify-end px-5 pb-10 pt-24 sm:px-8 lg:w-[38vw] lg:pb-20">
          <h2 id="fieldbook-title" className="display text-[length:var(--text-title)]">
            Five stages between a spreadsheet and a price.
          </h2>
          <p className="prose-measure mt-6 text-lg leading-relaxed text-graphite">
            The pipeline runs as five Python modules in <span className="num text-[0.9em]">backend/pipeline</span>. These are
            its real numbers from the last run.
          </p>
          <p className="mt-10 hidden items-center gap-3 text-sm text-graphite lg:flex">
            <svg width="40" height="10" viewBox="0 0 40 10" aria-hidden>
              <path d="M0 5h36M31 1l5 4-5 4" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            Keep scrolling
          </p>
        </div>
        {pages.map((p) => (
          <article
            key={p.n}
            data-page
            className="flex flex-col border-t border-concrete px-5 py-12 sm:px-8 lg:w-[min(46rem,72vw)] lg:border-l lg:border-t-0 lg:px-14 lg:py-24"
          >
            <header className="flex items-baseline gap-5">
              <span className="num text-sm text-flag-ink">Stage {p.n}/5</span>
              <h3 className="title text-[clamp(2rem,3.4vw,3rem)]">{p.title}</h3>
            </header>
            <p data-fade className="prose-measure mt-5 text-lg leading-relaxed text-graphite">
              {p.line}
            </p>
            <div className="mt-10 grid gap-10 md:grid-cols-[1.25fr_1fr] md:items-end lg:mt-auto">
              <figure className="min-h-40">
                {p.figure}
                {p.legend && (
                  <figcaption className="mt-3 flex flex-wrap gap-4 text-xs text-graphite">
                    {p.legend.map(([c, l]) => (
                      <span key={l} className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-3 w-2" style={{ background: c, outline: c === "#d7e3ff" ? "1px solid #1d4fcf" : undefined }} />
                        {l}
                      </span>
                    ))}
                  </figcaption>
                )}
              </figure>
              <dl data-fade className="text-sm">
                {p.rows.map(([k, v], i) => (
                  <Row key={k} k={k} v={v} strong={i === p.rows.length - 1} />
                ))}
              </dl>
            </div>
          </article>
        ))}
        <div className="hidden w-[10vw] lg:block" aria-hidden />
      </div>
    </section>
  );
}
