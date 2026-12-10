"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { StakeMark } from "./StakeMark";

const LINKS = [
  { href: "/model", label: "Method" },
  { href: "/leaderboard", label: "Leaderboard" },
];

/** Floating site navigation for the public pages. Glass is used here only:
 * it is the one floating functional layer over moving imagery. */
export function Navbar({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const { status, user } = useAuth();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const dark = tone === "dark";
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4">
      <nav
        aria-label="Main"
        className={`mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-4 border px-4 transition-[background-color,border-color,backdrop-filter] duration-500 sm:px-5 ${
          scrolled
            ? dark
              ? "border-ink-line bg-ink/70 backdrop-blur-xl"
              : "border-concrete bg-paper/80 backdrop-blur-xl"
            : "border-transparent bg-transparent"
        } ${dark ? "text-vellum" : "text-ink"}`}
      >
        <Link href="/" className="flex items-center gap-2.5 font-semibold" aria-label="HomeWorth home">
          <StakeMark className="h-6 w-6" />
          <span className="title text-lg tracking-tight">HomeWorth</span>
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? "page" : undefined}
              className={`hidden h-10 items-center px-3 text-sm transition-colors sm:inline-flex ${
                dark ? "text-fog hover:text-vellum aria-[current=page]:text-vellum" : "text-graphite hover:text-ink aria-[current=page]:text-ink"
              }`}
            >
              {l.label}
            </Link>
          ))}
          {status === "authenticated" ? (
            <Link href="/app" className="inline-flex h-10 items-center gap-2 bg-flag px-4 text-sm font-semibold text-ink transition-colors hover:bg-[#ff5c9d]">
              Open workspace
              <span className="sr-only">as {user?.name}</span>
            </Link>
          ) : (
            <>
              <Link href="/login" className={`inline-flex h-10 items-center px-3 text-sm ${dark ? "text-fog hover:text-vellum" : "text-graphite hover:text-ink"}`}>
                Sign in
              </Link>
              <Link href="/register?next=/app" className="inline-flex h-10 items-center bg-flag px-4 text-sm font-semibold text-ink transition-colors hover:bg-[#ff5c9d]">
                Value my home
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
