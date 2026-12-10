"use client";

/**
 * History — CSR. Two lists, each rendered with stable keys:
 *  - Saved homes: full CRUD against /properties (search and sort are query
 *    parameters; rename/notes use PUT; delete has an undo).
 *  - Every estimate you have run, from /predictions/me.
 */
import * as Tabs from "@radix-ui/react-tabs";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { PageHead, StateBlock } from "@/components/app/AppShell";
import { IconEdit, IconSearch, IconTrash } from "@/components/app/Icons";
import { Button } from "@/components/Button";
import { IntervalLine } from "@/components/StakeTag";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ApiError, type Page, type PredictionLog, type SavedProperty } from "@/lib/api";
import { dateTime, money, num } from "@/lib/format";

const SORTS = [
  { value: "recent", label: "Recently updated" },
  { value: "value_high", label: "Highest value" },
  { value: "value_low", label: "Lowest value" },
  { value: "name", label: "Name A–Z" },
] as const;

function SavedRow({ p, onChanged, onDelete }: { p: SavedProperty; onChanged: (p: SavedProperty) => void; onDelete: (p: SavedProperty) => void }) {
  const { authed } = useAuth();
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(p.label);
  const [notes, setNotes] = useState(p.notes);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return setErr("Give the home a name.");
    setBusy(true);
    setErr(null);
    try {
      onChanged(await authed<SavedProperty>(`/properties/${p.id}`, { method: "PUT", body: { label: label.trim(), notes } }));
      setEditing(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  const f = p.features;
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24, transition: { duration: 0.18 } }} className="border border-line bg-raised">
      <div className="grid gap-5 p-5 md:grid-cols-[1fr_15rem_auto] md:items-center">
        {editing ? (
          <form onSubmit={save} className="space-y-3 md:col-span-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Name
                <input ref={input} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} className="mt-1.5 h-11 w-full border border-line-strong bg-raised px-3 text-base" />
              </label>
              <label className="text-sm font-medium">
                Notes
                <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Corner lot, needs a roof…" className="mt-1.5 h-11 w-full border border-line-strong bg-raised px-3 text-base" />
              </label>
            </div>
            {err && <p role="alert" className="text-sm text-apwa-red">{err}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={busy}>Save changes</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(false); setLabel(p.label); setNotes(p.notes); }}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="min-w-0">
              <h3 className="truncate font-semibold">{p.label}</h3>
              <p className="num mt-1 text-xs text-muted">
                {f.zipcode} · {num(f.sqft_living)} ft² · {f.bedrooms} bd · {f.bathrooms} ba · grade {f.grade} · built {f.yr_built}
              </p>
              {p.notes && <p className="mt-2 text-sm text-muted">{p.notes}</p>}
            </div>
            <div>
              <p className="num text-xl font-medium">{money(p.estimate)}</p>
              {p.low != null && p.high != null && p.estimate != null && (
                <div className="mt-2">
                  <IntervalLine low={p.low} high={p.high} price={p.estimate} />
                </div>
              )}
            </div>
            <div className="flex gap-1 md:justify-end">
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`Edit ${p.label}`}>
                <IconEdit className="h-4 w-4" /> Edit
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onDelete(p)} aria-label={`Delete ${p.label}`}>
                <IconTrash className="h-4 w-4" /> Delete
              </Button>
            </div>
          </>
        )}
      </div>
    </motion.li>
  );
}

function SavedHomes() {
  const { authed } = useAuth();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]["value"]>("recent");
  const query = useDebouncedValue(q, 300);
  const list = useApi<Page<SavedProperty>>("/properties", { q: query, sort }, (d) => d.items.length === 0);
  const [undo, setUndo] = useState<SavedProperty | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function remove(p: SavedProperty) {
    list.setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== p.id), total: d.total - 1 } : d));
    try {
      await authed(`/properties/${p.id}`, { method: "DELETE" });
      setUndo(p);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setUndo(null), 6000);
    } catch {
      list.reload();
    }
  }

  async function restore() {
    if (!undo) return;
    const { label, notes, features, estimate, low, high } = undo;
    setUndo(null);
    await authed("/properties", { method: "POST", body: { label, notes, features, estimate, low, high } });
    list.reload();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="flex h-11 min-w-[16rem] flex-1 items-center gap-2 border border-line-strong bg-raised px-3 focus-within:border-chalk">
          <IconSearch className="h-4 w-4 text-muted" />
          <span className="sr-only">Search saved homes</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names and notes" className="h-full w-full bg-transparent outline-none" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-11 border border-line-strong bg-raised px-2">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>

      {list.error ? (
        <StateBlock kind="error" title="Saved homes could not load." body={list.error.message} action={<Button size="sm" variant="secondary" onClick={list.reload}>Try again</Button>} />
      ) : list.loading && !list.data ? (
        <StateBlock kind="loading" title="Loading your saved homes…" />
      ) : list.empty ? (
        <StateBlock kind="empty" title={query ? `Nothing matches “${query}”.` : "No saved homes yet."} body={query ? "Try another word." : "Run an estimate in the workspace and press Save home to keep it here."} />
      ) : (
        <ul className="space-y-3" aria-label="Saved homes">
          <AnimatePresence initial={false}>
            {list.data?.items.map((p) => (
              <SavedRow key={p.id} p={p} onDelete={remove} onChanged={(np) => list.setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === np.id ? np : x)) } : d))} />
            ))}
          </AnimatePresence>
        </ul>
      )}
      <div aria-live="polite" className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 lg:bottom-6">
        {undo && (
          <div className="flex items-center gap-4 bg-ink px-4 py-2.5 text-sm text-vellum shadow-lg">
            Deleted “{undo.label}”.
            <button onClick={restore} className="font-semibold text-flag underline">Undo</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Estimates() {
  const [skip, setSkip] = useState(0);
  const limit = 15;
  const list = useApi<Page<PredictionLog>>("/predictions/me", { limit, skip }, (d) => d.items.length === 0);
  if (list.error) return <StateBlock kind="error" title="Your estimates could not load." body={list.error.message} action={<Button size="sm" variant="secondary" onClick={list.reload}>Try again</Button>} />;
  if (list.loading && !list.data) return <StateBlock kind="loading" title="Loading your estimates…" />;
  if (list.empty) return <StateBlock kind="empty" title="No estimates yet." body="Every estimate you run in the workspace is logged here." />;
  const d = list.data!;
  return (
    <div>
      <div className="overflow-x-auto border border-line bg-raised">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="sr-only">Your estimates, newest first</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="px-4 py-3 font-medium">When</th>
              <th scope="col" className="px-4 py-3 font-medium">Home</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Estimate</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Range</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Model</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0 hover:bg-sunk">
                <td className="whitespace-nowrap px-4 py-3 text-muted">{dateTime(p.created_at)}</td>
                <td className="num px-4 py-3 text-xs">
                  {p.input.zipcode} · {num(p.input.sqft_living)} ft² · {p.input.bedrooms} bd · grade {p.input.grade}
                </td>
                <td className="num px-4 py-3 text-right font-medium">{money(p.price)}</td>
                <td className="num whitespace-nowrap px-4 py-3 text-right text-xs text-muted">
                  {money(p.low)} – {money(p.high)}
                </td>
                <td className="num px-4 py-3 text-right text-xs">v{p.model_version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-muted">
        <span className="num">
          {skip + 1}–{Math.min(skip + limit, d.total)} of {d.total}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - limit))}>Newer</Button>
          <Button size="sm" variant="secondary" disabled={skip + limit >= d.total} onClick={() => setSkip(skip + limit)}>Older</Button>
        </div>
      </div>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <div>
      <PageHead title="History" lede="Homes you saved, and every estimate you have run." />
      <Tabs.Root defaultValue="saved" className="px-5 py-6 sm:px-8">
        <Tabs.List aria-label="History" className="mb-6 flex gap-6 border-b border-line">
          {[
            ["saved", "Saved homes"],
            ["estimates", "All estimates"],
          ].map(([v, l]) => (
            <Tabs.Trigger key={v} value={v} className="-mb-px h-11 border-b-2 border-transparent text-sm text-muted transition-colors hover:text-text data-[state=active]:border-flag data-[state=active]:font-semibold data-[state=active]:text-text">
              {l}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="saved">
          <SavedHomes />
        </Tabs.Content>
        <Tabs.Content value="estimates">
          <Estimates />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
