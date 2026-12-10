/**
 * Build-time data for the static pages. Each reader tries the live service
 * first (FastAPI / Express gateway) and falls back to the JSON snapshot the
 * pipeline writes, so `next build` works even with the backend offline.
 */
import marketSnapshot from "@/data/market.snapshot.json";
import metricsSnapshot from "@/data/metrics.snapshot.json";
import type { MetricsDoc } from "./api";

const API = process.env.API_URL ?? "http://localhost:8000";
const GATEWAY = process.env.GATEWAY_URL ?? "http://localhost:4000";

export type Market = typeof marketSnapshot;

async function tryJson<T>(url: string, init?: RequestInit & { next?: { revalidate?: number | false } }): Promise<T | null> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(2500) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export function getMetricsSnapshot(): MetricsDoc {
  return metricsSnapshot as unknown as MetricsDoc;
}

export async function getMarket(revalidate: number | false = false): Promise<Market & { live: boolean }> {
  const live = await tryJson<Market>(`${GATEWAY}/market/summary`, { next: { revalidate } });
  return live ? { ...marketSnapshot, ...live, live: true } : { ...marketSnapshot, live: false };
}

export type Leaderboard = {
  runs: { version: number; algorithm: string; metrics: MetricsDoc["metrics"]; cv: MetricsDoc["cv"]; created_at: string; is_current: boolean; test_rows: number }[];
  candidates: MetricsDoc["leaderboard"];
  current_version: number | null;
  pipeline: MetricsDoc["pipeline"] | null;
};

export async function getLeaderboard(revalidate: number): Promise<Leaderboard & { live: boolean }> {
  const live = await tryJson<Leaderboard>(`${API}/public/leaderboard`, { next: { revalidate } });
  if (live && live.runs.length) return { ...live, live: true };
  const s = getMetricsSnapshot();
  return {
    runs: [{ version: s.version, algorithm: s.algorithm, metrics: s.metrics, cv: s.cv, created_at: s.created_at, is_current: true, test_rows: s.test_rows }],
    candidates: s.leaderboard,
    current_version: s.version,
    pipeline: s.pipeline,
    live: false,
  };
}
