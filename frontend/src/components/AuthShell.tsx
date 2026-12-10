"use client";

import Link from "next/link";
import { DuskPlate } from "@/components/landing/Closing";
import { StakeMark } from "./StakeMark";

/** Sign-in / sign-up frame: the finished house at dusk, dimmed, with the form
 * tied on like a stake tag. */
export function AuthShell({ title, lede, children, foot }: { title: string; lede: string; children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-ink text-vellum">
      <div className="absolute inset-0 opacity-70">
        <DuskPlate />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(18,22,20,.96)_0%,rgba(18,22,20,.86)_42%,rgba(18,22,20,.2)_100%)]" />
      <div className="relative mx-auto flex min-h-dvh max-w-[1400px] flex-col px-5 py-6 sm:px-8">
        <Link href="/" className="flex w-fit items-center gap-2.5 font-semibold" aria-label="HomeWorth home">
          <StakeMark className="h-6 w-6" />
          <span className="title text-lg">HomeWorth</span>
        </Link>
        <main className="flex flex-1 items-center py-10">
          <div className="w-full max-w-[27rem]">
            <h1 className="display text-[clamp(2.4rem,5vw,3.6rem)]">{title}</h1>
            <p className="mt-4 text-fog">{lede}</p>
            <div className="theme-light mt-8 border border-concrete bg-paper p-6 text-ink sm:p-7">
              {children}
            </div>
            <div className="mt-6 text-sm text-fog">{foot}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
