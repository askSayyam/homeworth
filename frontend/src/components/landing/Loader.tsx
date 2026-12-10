"use client";

/**
 * Loader: the parcel is surveyed while the hero sequence loads. Each edge of
 * the footprint draws in proportion to real load progress, its bearing and
 * length tick in, and the counter reads the true percentage. The outline is
 * drawn at exactly the stakes' positions in the first hero frame, so when the
 * ink lifts the drawing lands on the lot underneath.
 */
import { useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import { bearing } from "@/lib/format";
import type { Pt } from "./hero/scene";

type Props = { progress: number; stakes: Pt[]; ready: boolean; onDone: () => void };

const EDGE_FT = [64, 32, 64, 32];

export function Loader({ progress, stakes, ready, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const started = useRef(0);
  useEffect(() => {
    started.current = performance.now();
  }, []);
  const doneRef = useRef(false);

  // ease the visible number toward the real progress
  useEffect(() => {
    const target = { v: shown };
    const tw = gsap.to(target, {
      v: progress,
      duration: 0.6,
      ease: "power2.out",
      onUpdate: () => setShown(target.v),
    });
    return () => {
      tw.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  useEffect(() => {
    if (!ready || shown < 0.995 || doneRef.current || !root.current) return;
    doneRef.current = true;
    const wait = Math.max(0, 1500 - (performance.now() - started.current)) / 1000;
    const tl = gsap.timeline({ delay: wait, onComplete: onDone });
    tl.to(root.current.querySelectorAll("[data-readout]"), { opacity: 0, y: -8, duration: 0.35, stagger: 0.04, ease: "power2.in" })
      .to(root.current.querySelector("[data-ink]"), { opacity: 0, duration: 0.9, ease: "power2.inOut" }, "<0.1")
      .to(root.current.querySelector("[data-parcel]"), { opacity: 0, duration: 0.6 }, "-=0.3");
  }, [ready, shown, onDone]);

  const edges = stakes.map((a, i) => {
    const b = stakes[(i + 1) % stakes.length];
    const local = Math.min(1, Math.max(0, shown * 4 - i));
    const ang = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
    return { a, b, local, label: bearing(ang + 11.3), ft: EDGE_FT[i] };
  });

  return (
    <div ref={root} className="fixed inset-0 z-[60] text-vellum" role="status" aria-live="polite" aria-label={`Loading ${Math.round(shown * 100)}%`}>
      <div data-ink className="absolute inset-0 bg-ink" />
      <svg data-parcel className="absolute inset-0 h-full w-full" aria-hidden>
        {edges.map(({ a, b, local, label, ft }, i) => {
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          const up = deg > 90 || deg < -90 ? deg + 180 : deg;
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={a.x + (b.x - a.x) * local} y2={a.y + (b.y - a.y) * local} stroke="#eef0ec" strokeWidth={1.25} />
              <g transform={`translate(${mid.x} ${mid.y}) rotate(${up})`} opacity={local > 0.6 ? 1 : 0} style={{ transition: "opacity .4s" }}>
                <text y={i < 2 ? -12 : 22} textAnchor="middle" className="num hidden sm:block" fontSize={11} fill="#a6ada7">
                  {label} · {ft.toFixed(2)} ft
                </text>
              </g>
            </g>
          );
        })}
        {stakes.map((s, i) => (
          <g key={i} opacity={shown * 4 >= i ? 1 : 0} style={{ transition: "opacity .3s" }}>
            <circle cx={s.x} cy={s.y} r={4} fill="#ff3e8a" />
            <circle cx={s.x} cy={s.y} r={11} fill="none" stroke="#ff3e8a" strokeOpacity={0.45} />
          </g>
        ))}
      </svg>
      <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-6 p-5 sm:p-8">
        <div data-readout>
          <p className="display text-[clamp(1.9rem,6vw,4.5rem)] text-vellum">HomeWorth</p>
          <p className="mt-2 text-sm text-fog">Surveying parcel 7203 · King County, WA</p>
        </div>
        <p data-readout className="num shrink-0 text-[clamp(1.9rem,7vw,5.5rem)] leading-none text-flag" aria-hidden>
          {String(Math.round(shown * 100)).padStart(3, "0")}
        </p>
      </div>
    </div>
  );
}
