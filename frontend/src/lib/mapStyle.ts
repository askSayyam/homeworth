"use client";

/**
 * OpenFreeMap's free vector tiles (no API key), recoloured at load time into
 * the Staked palette: an ink survey sheet for the landing story and a vellum
 * sheet for the workspace.
 */
import type { Map as MLMap } from "maplibre-gl";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

const THEMES = {
  ink: {
    background: "#141917",
    land: "#171c19",
    park: "#18211b",
    water: "#0f1c27",
    road: "#2b322e",
    roadMajor: "#3a423d",
    building: "#1e2421",
    boundary: "#3a423c",
    label: "#8e968f",
    halo: "#121614",
  },
  vellum: {
    background: "#eef0ec",
    land: "#eef0ec",
    park: "#e1e8de",
    water: "#cfdcf2",
    road: "#ffffff",
    roadMajor: "#ffffff",
    building: "#e2e5df",
    boundary: "#b7bcb5",
    label: "#565d58",
    halo: "#eef0ec",
  },
} as const;

export type MapTheme = keyof typeof THEMES;

export function recolor(map: MLMap, theme: MapTheme) {
  const t = THEMES[theme];
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id.toLowerCase();
    try {
      if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", t.background);
      else if (layer.type === "fill") {
        const c = id.includes("water")
          ? t.water
          : id.includes("park") || id.includes("wood") || id.includes("grass") || id.includes("landcover")
            ? t.park
            : id.includes("building")
              ? t.building
              : t.land;
        map.setPaintProperty(layer.id, "fill-color", c);
        if (id.includes("building")) map.setPaintProperty(layer.id, "fill-outline-color", t.boundary);
      } else if (layer.type === "line") {
        const c = id.includes("water") || id.includes("river")
          ? t.water
          : id.includes("boundary") || id.includes("admin")
            ? t.boundary
            : id.includes("motorway") || id.includes("trunk") || id.includes("primary")
              ? t.roadMajor
              : t.road;
        map.setPaintProperty(layer.id, "line-color", c);
      } else if (layer.type === "symbol") {
        map.setPaintProperty(layer.id, "text-color", t.label);
        map.setPaintProperty(layer.id, "text-halo-color", t.halo);
        if (id.includes("poi")) map.setLayoutProperty(layer.id, "visibility", "none");
      }
    } catch {
      /* some layers carry data-driven paint we leave alone */
    }
  }
}

/** $/sqft heat: clear → chalk blue → flag pink → warm white */
export const HEAT_COLOR = [
  "interpolate",
  ["linear"],
  ["heatmap-density"],
  0,
  "rgba(47,107,255,0)",
  0.25,
  "rgba(47,107,255,0.35)",
  0.5,
  "rgba(140,90,240,0.55)",
  0.75,
  "rgba(255,62,138,0.75)",
  1,
  "rgba(255,226,236,0.95)",
] as const;
