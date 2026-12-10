"use client";

/**
 * MapView: the workspace map. Click anywhere in King County to drive a stake
 * (the subject home); comparables appear as timber stakes joined to it by
 * dashed dimension lines labelled with distance. Hovering a comparable card
 * highlights its stake, and vice versa.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Comparable } from "@/lib/api";
import { moneyShort } from "@/lib/format";
import { loadMaplibre } from "@/lib/maplibre";
import { recolor, STYLE_URL } from "@/lib/mapStyle";
import type { Map as MLMap, Marker } from "maplibre-gl";

type LngLat = { lat: number; long: number };

type Props = {
  subject: LngLat | null;
  comps: Comparable[];
  activeComp: number | null;
  onHoverComp: (id: number | null) => void;
  onPick: (p: LngLat) => void;
  flyTo?: LngLat & { zoom?: number; key: string };
};

const BOUNDS: [[number, number], [number, number]] = [
  [-122.62, 47.12],
  [-121.3, 47.82],
];

function stakeEl(kind: "subject" | "comp", label?: string) {
  const el = document.createElement("div");
  el.className = `hw-stake hw-stake--${kind}`;
  el.innerHTML = `
    <svg viewBox="0 0 28 44" width="${kind === "subject" ? 28 : 20}" height="${kind === "subject" ? 44 : 32}" aria-hidden="true">
      <rect x="11" y="4" width="4" height="38" fill="#b9874e"/>
      <path d="M11 42l2 2 2-2z" fill="#7d5527"/>
      <g class="hw-tape" style="transform-origin:15px 7px">
        <path d="M15 5c5 0 9 2 12 6-4 1-8 0-12-2z" fill="${kind === "subject" ? "#ff3e8a" : "#f2c200"}"/>
        <path d="M15 10c4 .5 7 2 9 5-3 .5-6 0-9-1.5z" fill="${kind === "subject" ? "#ff3e8a" : "#f2c200"}" opacity=".75"/>
      </g>
    </svg>
    ${label ? `<span class="hw-chip num">${label}</span>` : ""}`;
  return el;
}

export function MapView({ subject, comps, activeComp, onHoverComp, onPick, flyTo }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const subjectMarker = useRef<Marker | null>(null);
  const compMarkers = useRef<Map<number, Marker>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const hoverRef = useRef(onHoverComp);
  hoverRef.current = onHoverComp;

  useEffect(() => {
    let cancelled = false;
    let m: MLMap | null = null;
    loadMaplibre().then((maplibre) => {
      if (cancelled || !box.current) return;
      m = new maplibre.Map({
        container: box.current,
        style: STYLE_URL,
        center: [-122.2, 47.55],
        zoom: 9.4,
        maxBounds: [
          [-123.2, 46.9],
          [-120.8, 48.1],
        ],
        attributionControl: { compact: true },
        dragRotate: false,
      });
      map.current = m;
      m.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
      const timer = setTimeout(() => !m?.isStyleLoaded() && setFailed(true), 12000);
      m.on("load", () => {
        clearTimeout(timer);
        recolor(m!, window.matchMedia("(prefers-color-scheme: dark)").matches ? "ink" : "vellum");
        m!.addSource("links", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m!.addLayer({
          id: "links",
          type: "line",
          source: "links",
          paint: {
            "line-color": ["case", ["boolean", ["get", "active"], false], "#7d5527", "#b9874e"],
            "line-width": ["case", ["boolean", ["get", "active"], false], 2.2, 1.3],
            "line-dasharray": [3, 2],
          },
        });
        m!.addLayer({
          id: "link-labels",
          type: "symbol",
          source: "links",
          layout: { "symbol-placement": "line-center", "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, -0.8] },
          paint: { "text-color": "#b9874e", "text-halo-color": window.matchMedia("(prefers-color-scheme: dark)").matches ? "#121614" : "#eef0ec", "text-halo-width": 1.6 },
        });
        setReady(true);
      });
      m.on("click", (e) => {
        const { lng, lat } = e.lngLat;
        if (lng < BOUNDS[0][0] || lng > BOUNDS[1][0] || lat < BOUNDS[0][1] || lat > BOUNDS[1][1]) return;
        pickRef.current({ lat: +lat.toFixed(5), long: +lng.toFixed(5) });
      });
    });
    return () => {
      cancelled = true;
      m?.remove();
      map.current = null;
    };
  }, []);

  // fly when the zipcode changes
  useEffect(() => {
    if (!ready || !flyTo) return;
    map.current?.flyTo({ center: [flyTo.long, flyTo.lat], zoom: flyTo.zoom ?? 13, duration: 1400, essential: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, flyTo?.key]);

  // the subject stake
  useEffect(() => {
    if (!ready || !map.current) return;
    subjectMarker.current?.remove();
    subjectMarker.current = null;
    if (!subject) return;
    loadMaplibre().then((maplibre) => {
      subjectMarker.current = new maplibre.Marker({ element: stakeEl("subject"), anchor: "bottom" }).setLngLat([subject.long, subject.lat]).addTo(map.current!);
    });
  }, [ready, subject]);

  // comparables + dimension lines
  useEffect(() => {
    if (!ready || !map.current) return;
    compMarkers.current.forEach((mk) => mk.remove());
    compMarkers.current.clear();
    const src = map.current.getSource("links") as { setData: (d: unknown) => void } | undefined;
    if (!subject || comps.length === 0) {
      src?.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    loadMaplibre().then((maplibre) => {
      comps.forEach((c) => {
        const el = stakeEl("comp", moneyShort(c.price));
        el.addEventListener("mouseenter", () => hoverRef.current(c.id));
        el.addEventListener("mouseleave", () => hoverRef.current(null));
        compMarkers.current.set(c.id, new maplibre.Marker({ element: el, anchor: "bottom" }).setLngLat([c.long, c.lat]).addTo(map.current!));
      });
      const bounds = new maplibre.LngLatBounds([subject.long, subject.lat], [subject.long, subject.lat]);
      comps.forEach((c) => bounds.extend([c.long, c.lat]));
      map.current!.fitBounds(bounds, { padding: { top: 70, bottom: 50, left: 50, right: 70 }, maxZoom: 15.5, duration: 1200 });
    });
  }, [ready, subject, comps]);

  // keep lines + active state in sync
  useEffect(() => {
    if (!ready || !map.current) return;
    const src = map.current.getSource("links") as { setData: (d: unknown) => void } | undefined;
    if (!src || !subject) return;
    src.setData({
      type: "FeatureCollection",
      features: comps.map((c) => ({
        type: "Feature",
        properties: { label: `${c.distance_km.toFixed(2)} km`, active: c.id === activeComp },
        geometry: { type: "LineString", coordinates: [[subject.long, subject.lat], [c.long, c.lat]] },
      })),
    });
    compMarkers.current.forEach((mk, id) => mk.getElement().classList.toggle("is-active", id === activeComp));
  }, [ready, subject, comps, activeComp]);

  return (
    <div className="relative h-full min-h-[22rem] w-full overflow-hidden border border-line bg-sunk">
      <div ref={box} className="h-full w-full" />
      {!ready && !failed && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted" role="status">
          Unrolling the map…
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted" role="alert">
          Map tiles could not load (offline?). You can still pick a neighbourhood from the form.
        </div>
      )}
      {ready && !subject && (
        <p className="pointer-events-none absolute left-3 top-3 border border-line bg-raised/95 px-3 py-2 text-sm">
          Click the map to drop a stake on your home.
        </p>
      )}
    </div>
  );
}
