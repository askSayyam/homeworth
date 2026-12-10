"use client";

/**
 * "Comparables, not guesses." The example home's six nearest sales arrive
 * ordered by distance; as the section settles they re-rank themselves (GSAP
 * Flip) by similarity, which is how the workspace presents them.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { CompCard } from "@/components/CompCard";
import { StakeTag } from "@/components/StakeTag";
import example from "@/data/example-home.json";
import type { Comparable } from "@/lib/api";
import { signedMoney } from "@/lib/format";
import { Flip, gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";

const comps = example.comps as Comparable[];
const byDistance = [...comps].sort((a, b) => a.distance_km - b.distance_km);
const bySimilarity = [...comps].sort((a, b) => b.similarity - a.similarity);

export function CompsStory({ coverage }: { coverage: number }) {
  const root = useRef<HTMLElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [ranked, setRanked] = useState(false);
  const flipState = useRef<Flip.FlipState | null>(null);

  const order = ranked ? bySimilarity : byDistance;

  useGSAP(
    () => {
      gsap.from("[data-rise]", {
        y: 30,
        opacity: 0,
        stagger: 0.07,
        duration: 1,
        scrollTrigger: { trigger: root.current, start: "top 70%" },
      });
      ScrollTrigger.create({
        trigger: grid.current,
        start: "top 45%",
        onEnter: () => {
          flipState.current = Flip.getState(grid.current!.children);
          setRanked(true);
        },
        onLeaveBack: () => {
          flipState.current = Flip.getState(grid.current!.children);
          setRanked(false);
        },
      });
    },
    { scope: root },
  );

  useLayoutEffect(() => {
    if (!flipState.current) return;
    Flip.from(flipState.current, { duration: 0.9, ease: "expo.inOut", stagger: 0.04, absolute: false });
    flipState.current = null;
  }, [ranked]);

  return (
    <section ref={root} aria-labelledby="comps-title" className="theme-light bg-vellum px-5 py-28 text-ink sm:px-8 lg:py-40">
      <div className="mx-auto max-w-[1400px]">
        <div className="max-w-[44rem]">
          <h2 id="comps-title" data-rise className="display text-[length:var(--text-title)]">
            Comparables, not guesses.
          </h2>
          <p data-rise className="prose-measure mt-6 text-lg leading-relaxed text-graphite">
            Every estimate comes with the most similar sales within 3 km, found with a MongoDB geospatial query and ranked by size,
            rooms, build grade and age. You can check the number against the street.
          </p>
        </div>

        <div className="mt-16 grid gap-10 lg:grid-cols-[minmax(18rem,26rem)_1fr] lg:gap-14">
          <div data-rise className="lg:sticky lg:top-28 lg:self-start">
            <StakeTag
              price={example.price}
              low={example.low}
              high={example.high}
              coverage={coverage}
              title={`Example home · ${example.area}`}
              meta={
                <ul className="space-y-2">
                  {example.drivers.slice(0, 3).map((d) => (
                    <li key={d.key} className="flex justify-between gap-4">
                      <span className="text-muted">{d.label}</span>
                      <span className="num text-link">{signedMoney(d.delta)}</span>
                    </li>
                  ))}
                </ul>
              }
            />
          </div>
          <div>
            <div className="mb-4 flex items-center justify-between gap-4 text-sm text-graphite" aria-live="polite">
              <span>{ranked ? "Ranked by similarity" : "Ordered by distance"}</span>
              <span className="num text-xs">{comps.length} sales · ≤ 3 km</span>
            </div>
            <div ref={grid} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {order.map((c, i) => (
                <CompCard key={c.id} comp={c} estimate={example.price} rank={ranked ? i + 1 : undefined} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
