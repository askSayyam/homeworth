"use client";

/** Loads maplibre-gl on demand and points it at the worker copied into
 * /public/maplibre (the bundler cannot resolve maplibre 6's module worker). */
let loaded: Promise<typeof import("maplibre-gl")> | null = null;

export function loadMaplibre() {
  loaded ??= import("maplibre-gl").then((m) => {
    m.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    return m;
  });
  return loaded;
}
