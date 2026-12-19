"use client";

/**
 * useFrameSequence: preloads the hero's scroll-scrubbed image sequence and
 * reports real progress for the loader. Frames are fetched coarse-to-fine
 * (every 8th frame first) so scrubbing works before the full set arrives.
 * When /hero/manifest.json is missing it falls back to the procedural
 * drawing and reports progress from font loading only.
 */
import { useEffect, useRef, useState } from "react";

export type FrameManifest = { count: number; width: number; height: number; desktop: string; hd?: string; mobile: string; pad: number };

type State = {
  mode: "loading" | "frames" | "procedural";
  progress: number; // 0..1 of the priority set
  frames: React.RefObject<(HTMLImageElement | null)[]>;
  manifest: FrameManifest | null;
};

/** below this width the hero fits the video around the house instead of covering the screen */
export const PHONE_MAX = 760;

const frameUrl = (pattern: string, i: number, pad: number) => pattern.replace("{n}", String(i + 1).padStart(pad, "0"));

export function useFrameSequence(): State {
  const frames = useRef<(HTMLImageElement | null)[]>([]);
  const [mode, setMode] = useState<State["mode"]>("loading");
  const [progress, setProgress] = useState(0);
  const [manifest, setManifest] = useState<FrameManifest | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fonts = document.fonts?.ready ?? Promise.resolve();

    // "no-cache" revalidates the tiny manifest, so a stale cached 404 from
    // before the frames existed can't hide them
    fetch("/hero/manifest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? (r.json() as Promise<FrameManifest>) : Promise.reject()))
      .then(async (m) => {
        if (cancelled) return;
        setManifest(m);
        frames.current = new Array(m.count).fill(null);
        // phones get a light 1280 px set (the hero fits the house to the
        // screen width there); retina laptops and big monitors get 2560 px;
        // everything else 1600 px, so nobody downloads more than they need
        const physicalWidth = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2);
        const pattern =
          window.innerWidth < PHONE_MAX ? m.mobile : m.hd && physicalWidth > 1700 ? m.hd : m.desktop;
        const priority = Array.from({ length: m.count }, (_, i) => i).filter((i) => i % 8 === 0 || i === m.count - 1);
        const rest = Array.from({ length: m.count }, (_, i) => i).filter((i) => !priority.includes(i));
        let done = 0;
        const load = (i: number) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => {
              frames.current[i] = img;
              resolve();
            };
            img.onerror = () => resolve();
            img.src = frameUrl(pattern, i, m.pad);
          });
        await Promise.all(
          priority.map((i) =>
            load(i).then(() => {
              done++;
              if (!cancelled) setProgress(done / priority.length);
            }),
          ),
        );
        await fonts;
        if (cancelled) return;
        setMode("frames");
        for (let k = 0; k < rest.length; k += 6) await Promise.all(rest.slice(k, k + 6).map(load));
      })
      .catch(async () => {
        if (cancelled) return;
        setProgress(0.35);
        await fonts;
        if (cancelled) return;
        setProgress(1);
        setMode("procedural");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { mode, progress, frames, manifest };
}

/** nearest loaded frame to index i (fills gaps while fine frames stream in) */
export function nearestFrame(frames: (HTMLImageElement | null)[], i: number) {
  for (let d = 0; d < frames.length; d++) {
    if (frames[i - d]) return frames[i - d];
    if (frames[i + d]) return frames[i + d];
  }
  return null;
}
