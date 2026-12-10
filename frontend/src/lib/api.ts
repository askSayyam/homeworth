/** Typed fetch wrapper for the FastAPI backend. Errors from the API arrive as
 * {"error": {code, message, details?}} and are rethrown as ApiError. */

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  form?: Record<string, string>;
  token?: string | null;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
};

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const url = new URL(path, API_URL);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (opts.form) {
    body = new URLSearchParams(opts.form);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers["Content-Type"] = "application/json";
  }
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? "GET", headers, body, credentials: "include", signal: opts.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "network", "Can't reach the HomeWorth API. Is the backend running on " + API_URL + "?");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? "error", e.message ?? `Request failed (${res.status})`, e.details);
  }
  return data as T;
}

/* ───────────── shared API types ───────────── */
export type Role = "user" | "admin";
export type User = { id: string; name: string; email: string; role: Role; created_at: string; predictions?: number | null };
export type TokenResponse = { access_token: string; token_type: "bearer"; expires_in: number; user: User };

export type HouseFeatures = {
  zipcode: string;
  lat: number;
  long: number;
  bedrooms: number;
  bathrooms: number;
  sqft_living: number;
  sqft_lot: number;
  floors: number;
  waterfront: number;
  view: number;
  condition: number;
  grade: number;
  sqft_basement: number;
  yr_built: number;
  yr_renovated: number;
};

export type Driver = { key: string; label: string; delta: number };
export type Prediction = {
  id: string;
  price: number;
  low: number;
  high: number;
  confidence: number;
  price_per_sqft: number;
  zip_median_price: number | null;
  zip_median_ppsf: number | null;
  area: string | null;
  drivers: Driver[];
  model_version: number;
  algorithm: string;
  created_at: string;
};

export type Comparable = {
  id: number;
  price: number;
  sold_on: string;
  bedrooms: number;
  bathrooms: number;
  sqft_living: number;
  grade: number;
  yr_built: number;
  zipcode: string;
  lat: number;
  long: number;
  distance_km: number;
  similarity: number;
};

export type PredictionLog = {
  id: string;
  user_id: string;
  user_email?: string | null;
  input: HouseFeatures;
  price: number;
  low: number;
  high: number;
  model_version: number;
  created_at: string;
};

export type Page<T> = { items: T[]; total: number; limit: number; skip: number };

export type SavedProperty = {
  id: string;
  label: string;
  notes: string;
  features: HouseFeatures;
  estimate: number | null;
  low: number | null;
  high: number | null;
  created_at: string;
  updated_at: string;
};

export type ZipInfo = {
  zipcode: string;
  area: string | null;
  median_price: number;
  median_ppsf: number;
  count: number;
  lat: number;
  long: number;
  median_sqft: number;
};

export type LeaderRow = {
  algorithm: string;
  r2: number;
  mae: number;
  rmse: number;
  cv_r2: number;
  cv_mae: number;
  cv_rmse: number;
};

export type MetricsDoc = {
  version: number;
  algorithm: string;
  task: "regression";
  created_at: string;
  metrics: { r2: number; mae: number; rmse: number; mape: number; interval_coverage: number; interval_median_width: number };
  cv: { cv_r2: number; cv_mae: number; cv_rmse: number };
  leaderboard: LeaderRow[];
  charts: {
    scatter: { actual: number; predicted: number; residual: number }[];
    residual_histogram: { from: number; to: number; count: number }[];
    feature_importance: { feature: string; label: string; importance: number }[];
  };
  pipeline: {
    gather: { rows_read: number; rows_accepted: number; rows_rejected: number; columns: number; dataset_version: number; source: string };
    clean: {
      rows_before: number;
      rows_after: number;
      nulls_before: number;
      values_imputed: number;
      exact_duplicates_removed: number;
      repeat_sales_removed: number;
      outliers_removed: number;
      outliers_bedroom_rule: number;
      outliers_iqr: number;
      price_median: number;
    };
    features: { engineered: string[]; transformations: string[]; input_features: number; model_features: number; zipcodes: number; train_rows: number; test_rows: number };
  };
  test_rows: number;
  history?: { version: number; algorithm: string; metrics: MetricsDoc["metrics"]; created_at: string }[];
};
