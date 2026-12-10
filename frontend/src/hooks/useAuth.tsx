"use client";

/**
 * useAuth: custom hook + provider for the session.
 * - The short-lived JWT lives in memory (mirrored to sessionStorage so a
 *   reload in the same tab keeps you signed in).
 * - The refresh token is an httpOnly cookie set by FastAPI; on load we try a
 *   silent refresh so a new tab restores the session.
 * - A non-secret `hw_session` cookie lets proxy.ts redirect anonymous
 *   visitors away from /app before any private UI renders.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type TokenResponse, type User } from "@/lib/api";

type Status = "loading" | "authenticated" | "anonymous";

type AuthValue = {
  user: User | null;
  token: string | null;
  status: Status;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  /** api() with the bearer token attached and one silent refresh on expiry */
  authed: <T>(path: string, opts?: Parameters<typeof api>[1]) => Promise<T>;
};

const AuthContext = createContext<AuthValue | null>(null);
const STORE = "hw_session_v1";

function setSessionCookie(on: boolean) {
  document.cookie = on ? "hw_session=1; path=/; max-age=604800; samesite=lax" : "hw_session=; path=/; max-age=0; samesite=lax";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const tokenRef = useRef<string | null>(null);

  const accept = useCallback((t: TokenResponse) => {
    tokenRef.current = t.access_token;
    setToken(t.access_token);
    setUser(t.user);
    setStatus("authenticated");
    setSessionCookie(true);
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ token: t.access_token, user: t.user }));
    } catch {}
    return t.user;
  }, []);

  const clear = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setStatus("anonymous");
    setSessionCookie(false);
    try {
      sessionStorage.removeItem(STORE);
    } catch {}
  }, []);

  const refresh = useCallback(async () => {
    try {
      return accept(await api<TokenResponse>("/auth/refresh", { method: "POST" }));
    } catch {
      clear();
      return null;
    }
  }, [accept, clear]);

  useEffect(() => {
    let stored: { token: string; user: User } | null = null;
    try {
      stored = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
    } catch {}
    if (stored?.token) {
      tokenRef.current = stored.token;
      setToken(stored.token);
      setUser(stored.user);
      setStatus("authenticated");
      // confirm the token is still good; refresh if not
      api<User>("/me", { token: stored.token })
        .then((u) => setUser(u))
        .catch(() => refresh());
    } else {
      refresh();
    }
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) =>
      accept(await api<TokenResponse>("/token", { method: "POST", form: { username: email, password } })),
    [accept],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await api<User>("/register", { method: "POST", body: { name, email, password } });
      return login(email, password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    clear();
  }, [clear]);

  const authed = useCallback(
    async <T,>(path: string, opts: Parameters<typeof api>[1] = {}): Promise<T> => {
      try {
        return await api<T>(path, { ...opts, token: tokenRef.current });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          const u = await refresh();
          if (u) return api<T>(path, { ...opts, token: tokenRef.current });
        }
        throw err;
      }
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ user, token, status, login, register, logout, authed }),
    [user, token, status, login, register, logout, authed],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
