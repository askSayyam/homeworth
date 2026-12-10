"use client";

/**
 * useApi: runs an authenticated GET and exposes loading / empty / error /
 * data states, so every screen can render all four explicitly.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "./useAuth";

type Query = Record<string, string | number | boolean | undefined | null>;

export type ApiState<T> = {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  empty: boolean;
  reload: () => void;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
};

export function useApi<T>(path: string | null, query?: Query, isEmpty?: (d: T) => boolean): ApiState<T> {
  const { authed, status } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(query ?? {});
  const emptyRef = useRef(isEmpty);
  emptyRef.current = isEmpty;

  useEffect(() => {
    if (!path || status !== "authenticated") return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    authed<T>(path, { query: JSON.parse(key), signal: ctrl.signal })
      .then((d) => setData(d))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setError(e instanceof ApiError ? e : new ApiError(0, "error", String(e)));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [path, key, tick, status, authed]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const empty = !loading && !error && data != null && (emptyRef.current ? emptyRef.current(data) : false);
  return { data, error, loading, empty, reload, setData };
}
