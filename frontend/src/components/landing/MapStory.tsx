"use client";

/**
 * "Location is half the price." A pinned, non-interactive map whose camera is
 * flown by scroll: county → the price heat of 5,000 real sales → one street
 * in Kirkland where the example home and its comparables stand. MapLibre is
 * loaded only when the section nears the viewport.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import example from "@/data/example-home.json";
import { money } from "@/lib/format";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { loadMaplibre } from "@/lib/maplibre";
import { HEAT_COLOR, recolor, STYLE_URL } from "@/lib/mapStyle";
import type { Map as MLMap } from "maplibre-gl";

type Zip = { zipcode: string; area: string | null; median_ppsf: number; median_price: number; sales: number };
type Props = { top: Zip; bottom: Zip; medianPpsf: number; sales: number };

const KEYS = [
  { at: 0, center: [-122.1, 47.47] as [number, number], zoom: 8.7, pitch: 0, bearing: 0 },
  { at: 0.35, center: [-122.22, 47.6] as [number, number], zoom: 10.2, pitch: 30, bearing: -12 },
  { at: 0.7, center: [-122.2, 47.67] as [number, number], zoom: 12.4, pitch: 48, bearing: -28 },
  { at: 1, center: [example.features.long, example.features.lat] as [number, number], zoom: 15.2, pitch: 58, bearing: -36 },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function cameraAt(p: number) {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].at) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = smooth(Math.min(1, Math.max(0, (p - a.at) / (b.at - a.at))));
  return {
    center: [lerp(a.center[0], b.center[0], t), lerp(a.center[1], b.center[1], t)] as [number, number],
    zoom: lerp(a.zoom, b.zoom, t),
    pitch: lerp(a.pitch, b.pitch, t),
    bearing: lerp(a.bearing, b.bearing, t),
  };
}

export function MapStory({ top, bottom, medianPpsf, sales }: Props) {
  const root = useRef<HTMLElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  const progress = useRef(0);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "100% 0px" });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near || !mapEl.current || map.current) return;
    let cancelled = false;
    (async () => {
      const maplibre = await loadMaplibre();
      if (cancelled || !mapEl.current) return;
      const m = new maplibre.Map({
        container: mapEl.current,
        style: STYLE_URL,
        ...cameraAt(progress.current),
        interactive: false,
        attributionControl: { compact: true },
        fadeDuration: 0,
      });
      map.current = m;
      // only a style that never arrives counts as failure; stray tile errors don't
      const timer = setTimeout(() => setFailed(!m.isStyleLoaded()), 12000);
      m.on("load", async () => {
        clearTimeout(timer);
        setFailed(false);
        recolor(m, "ink");
        const pts: [number, number, number][] = await fetch("/data/kc-price-points.json").then((r) => r.json());
        m.addSource("sales", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: pts.map(([lon, lat, ppsf]) => ({ type: "Feature", properties: { ppsf }, geometry: { type: "Point", coordinates: [lon, lat] } })),
          },
        });
        m.addLayer({
          id: "heat",
          type: "heatmap",
          source: "sales",
          paint: {
            "heatmap-weight": ["interpolate", ["linear"], ["get", "ppsf"], 100, 0.05, 250, 0.35, 450, 1],
            "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 8, 0.45, 12, 1.1],
            "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 8, 6, 12, 22, 15, 40],
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            "heatmap-color": HEAT_COLOR as any,
            "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.85, 15, 0.25],
          },
        });
        m.addSource("comps", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: [
              { type: "Feature", properties: { kind: "subject" }, geometry: { type: "Point", coordinates: [example.features.long, example.features.lat] } },
              ...example.comps.map((c) => ({ type: "Feature" as const, properties: { kind: "comp" }, geometry: { type: "Point" as const, coordinates: [c.long, c.lat] } })),
            ],
          },
        });
        m.addLayer({
          id: "comps",
          type: "circle",
          source: "comps",
          minzoom: 12.5,
          paint: {
            "circle-radius": ["case", ["==", ["get", "kind"], "subject"], 9, 6],
            "circle-color": ["case", ["==", ["get", "kind"], "subject"], "#ff3e8a", "#b9874e"],
            "circle-stroke-color": "#121614",
            "circle-stroke-width": 2,
            "circle-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 13.5, 1],
            "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 13.5, 1],
          },
        });
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [near]);

  useEffect(() => () => map.current?.remove(), []);

  useGSAP(
    () => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const panels = gsap.utils.toArray<HTMLElement>("[data-panel]");
      gsap.set(panels.slice(1), { autoAlpha: 0, y: 24 });
      const tl = gsap.timeline();
      panels.forEach((p, i) => {
        if (i === 0) return;
        tl.to(panels[i - 1], { autoAlpha: 0, y: -24, duration: 0.3 }, i - 0.35).to(p, { autoAlpha: 1, y: 0, duration: 0.3 }, i - 0.2);
      });
      ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: "+=260%",
        pin: true,
        scrub: reduce ? false : 0.6,
        animation: tl,
        onUpdate: (self) => {
          progress.current = self.progress;
          map.current?.jumpTo(cameraAt(self.progress));
        },
      });
    },
    { scope: root },
  );

  const panels = [
    {
      title: "Location is half the price.",
      body: `Each glow is a real sale, ${sales.toLocaleString("en-US")} across 70 zipcodes. Brighter means more dollars per square foot.`,
    },
    {
      title: `${top.area} asks ${money(top.median_ppsf)} a foot.`,
      body: `${bottom.area} asks ${money(bottom.median_ppsf)}. The county median is ${money(medianPpsf)}. Latitude, longitude and zipcode are three of the model's strongest signals.`,
    },
    {
      title: "Then the street decides the rest.",
      body: `Zoom to one block in ${example.area}: the pink stake is the example home, the timber ones are its six closest comparable sales.`,
    },
  ];

  return (
    <section ref={root} aria-labelledby="map-title" className="relative h-dvh overflow-hidden bg-ink text-vellum">
      {/* maplibre's CSS makes its container position:relative, so size it via a wrapper */}
      <div className="absolute inset-0" aria-hidden>
        <div ref={mapEl} className="h-full w-full" />
      </div>
      {failed && (
        <div className="absolute inset-0 grid place-items-center text-sm text-fog">The map tiles could not load. The story continues without them.</div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(18,22,20,.96)_0%,rgba(18,22,20,.82)_32%,rgba(18,22,20,0)_64%)]" />
      <div className="relative mx-auto grid h-full max-w-[1400px] items-center px-5 sm:px-8">
        <div className="relative h-[19rem] max-w-[34rem]">
          {panels.map((p, i) => (
            <div key={i} data-panel className="absolute inset-0">
              {i === 0 ? (
                <h2 id="map-title" className="display text-[length:var(--text-title)]">
                  {p.title}
                </h2>
              ) : (
                <p className="display text-[length:var(--text-title)]">{p.title}</p>
              )}
              <p className="prose-measure mt-6 text-lg leading-relaxed text-fog">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute bottom-6 right-5 flex items-center gap-3 text-xs text-fog sm:right-8" aria-hidden>
        <span>$/ft²</span>
        <span className="h-2 w-40" style={{ background: "linear-gradient(90deg,rgba(47,107,255,.35),rgba(140,90,240,.6),#ff3e8a,#ffe2ec)" }} />
        <span>high</span>
      </div>
    </section>
  );
}
