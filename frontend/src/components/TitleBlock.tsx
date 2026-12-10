/**
 * TitleBlock: the boxed legend in the corner of an architectural drawing.
 * HomeWorth uses it wherever facts about the model are stated together.
 */
type Cell = { k: string; v: React.ReactNode; span?: 1 | 2 | 3; strong?: boolean };

export function TitleBlock({ cells, tone = "light", className = "" }: { cells: Cell[]; tone?: "light" | "dark"; className?: string }) {
  const dark = tone === "dark";
  return (
    <dl
      className={`grid grid-cols-2 border-l border-t md:grid-cols-6 ${dark ? "border-ink-line text-vellum" : "border-line-strong text-text"} ${className}`}
    >
      {cells.map((c, i) => (
        <div
          key={`${c.k}-${i}`}
          className={`border-b border-r p-4 sm:p-5 ${dark ? "border-ink-line" : "border-line-strong"} ${
            c.span === 3 ? "col-span-2 md:col-span-3" : c.span === 2 ? "col-span-2" : "col-span-1 md:col-span-1"
          }`}
        >
          <dt className={`text-xs ${dark ? "text-fog" : "text-muted"}`}>{c.k}</dt>
          <dd className={`mt-2 ${c.strong ? "num text-[clamp(1.6rem,2.6vw,2.4rem)] font-medium leading-none" : "text-base"}`}>{c.v}</dd>
        </div>
      ))}
    </dl>
  );
}
