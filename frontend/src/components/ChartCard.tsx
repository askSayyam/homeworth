/** Frame for one chart: a question as the title, what to read in it, the
 * chart, and a note on the data it was drawn from. */
export function ChartCard({ title, read, note, children, className = "" }: { title: string; read?: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <figure className={`flex min-w-0 flex-col border border-line bg-raised p-5 sm:p-6 ${className}`}>
      <figcaption>
        <h2 className="font-semibold">{title}</h2>
        {read && <p className="mt-1 max-w-[62ch] text-sm text-muted">{read}</p>}
      </figcaption>
      <div className="mt-5 min-h-0 flex-1">{children}</div>
      {note && <p className="mt-3 text-xs text-muted">{note}</p>}
    </figure>
  );
}
