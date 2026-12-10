"use client";

/**
 * Workspace shell (CSR): ink rail on desktop, bottom tab bar on phones.
 * RequireAuth sends anonymous visitors to /login and non-admins away from
 * admin pages, so private UI never renders without a valid session.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { StakeMark } from "@/components/StakeMark";
import { useAuth } from "@/hooks/useAuth";
import { IconChart, IconLedger, IconMap, IconOut, IconShield } from "./Icons";

const NAV = [
  { href: "/app", label: "Workspace", icon: IconMap },
  { href: "/app/metrics", label: "Metrics", icon: IconChart },
  { href: "/app/history", label: "History", icon: IconLedger },
  { href: "/admin", label: "Admin", icon: IconShield, admin: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status, user, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const needsAdmin = path.startsWith("/admin");
  // set while signing out so the guard below sends you home, not to /login
  const leaving = useRef(false);
  const signOut = async () => {
    leaving.current = true;
    await logout();
    router.replace("/");
  };

  useEffect(() => {
    if (status === "anonymous" && !leaving.current) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (status === "authenticated" && needsAdmin && user?.role !== "admin") router.replace("/app");
  }, [status, user, needsAdmin, path, router]);

  if (status !== "authenticated" || (needsAdmin && user?.role !== "admin")) {
    return (
      <div className="grid min-h-dvh place-items-center bg-surface text-muted" role="status">
        <div className="flex items-center gap-3 text-sm">
          <StakeMark className="h-6 w-6 animate-pulse" />
          Checking your session…
        </div>
      </div>
    );
  }

  const items = NAV.filter((n) => !n.admin || user?.role === "admin");
  const isActive = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));

  return (
    <div className="min-h-dvh bg-surface text-text lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-rail px-4 py-5 text-vellum lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2 font-semibold" aria-label="HomeWorth home">
          <StakeMark className="h-6 w-6" />
          <span className="title text-lg">HomeWorth</span>
        </Link>
        <nav aria-label="Workspace" className="mt-10 flex flex-col gap-1">
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className="group relative flex h-11 items-center gap-3 px-3 text-sm text-fog transition-colors hover:bg-ink-3 hover:text-vellum aria-[current=page]:bg-ink-3 aria-[current=page]:text-vellum"
            >
              <Icon className="h-5 w-5" />
              {label}
              {isActive(href) && <span aria-hidden className="ml-auto h-2 w-2 bg-flag" />}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-ink-line pt-4">
          <p className="truncate px-3 text-sm font-medium">{user?.name}</p>
          <p className="truncate px-3 text-xs text-fog">
            {user?.email} · {user?.role}
          </p>
          <button
            onClick={signOut}
            className="mt-3 flex h-10 w-full items-center gap-3 px-3 text-sm text-fog transition-colors hover:bg-ink-3 hover:text-vellum"
          >
            <IconOut className="h-5 w-5" /> Sign out
          </button>
        </div>
      </aside>

      {/* phone header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-rail px-4 text-vellum lg:hidden">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <StakeMark className="h-5 w-5" />
          <span className="title">HomeWorth</span>
        </Link>
        <button
          onClick={signOut}
          className="flex h-10 items-center gap-2 px-2 text-sm text-fog"
        >
          <IconOut className="h-5 w-5" /> Sign out
        </button>
      </header>

      <div className="min-w-0 pb-20 lg:pb-0">{children}</div>

      {/* phone tab bar */}
      <nav aria-label="Workspace" className="fixed inset-x-0 bottom-0 z-30 grid h-16 border-t border-ink-line bg-rail text-fog lg:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className="flex flex-col items-center justify-center gap-1 text-[11px] aria-[current=page]:text-vellum"
          >
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Page header used across the workspace. */
export function PageHead({ title, lede, actions }: { title: string; lede?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-5 pb-6 pt-8 sm:px-8 lg:pt-10">
      <div>
        <h1 className="title text-[clamp(1.8rem,3vw,2.5rem)]">{title}</h1>
        {lede && <p className="mt-2 max-w-[60ch] text-muted">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Shared loading / error / empty blocks so every API call shows its state. */
export function StateBlock({ kind, title, body, action }: { kind: "loading" | "error" | "empty"; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`flex flex-col items-start gap-3 border p-6 ${kind === "error" ? "border-apwa-red bg-[color-mix(in_oklab,var(--color-apwa-red)_6%,var(--surface-raised))]" : "border-line bg-raised"}`}>
      <div className="flex items-center gap-3">
        {kind === "loading" ? (
          <span className="relative block h-6 w-3 overflow-hidden" aria-hidden>
            <span className="absolute inset-x-[5px] top-0 h-6 animate-[stake-drive_1s_var(--ease-out-expo)_infinite] bg-stake" />
          </span>
        ) : (
          <span aria-hidden className={`h-3 w-3 ${kind === "error" ? "bg-apwa-red" : "bg-concrete"}`} />
        )}
        <p className="font-semibold">{title}</p>
      </div>
      {body && <p className="max-w-[60ch] text-sm text-muted">{body}</p>}
      {action}
    </div>
  );
}
