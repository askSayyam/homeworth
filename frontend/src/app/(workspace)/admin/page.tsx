"use client";

/**
 * Admin console — CSR, admin role only (the API answers 403 to anyone else).
 * Retrain or reload the model, manage users and roles, and read every user's
 * prediction log with filters sent as query parameters.
 */
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useCallback, useEffect, useState } from "react";
import { PageHead, StateBlock } from "@/components/app/AppShell";
import { IconRefresh, IconSearch, IconTrash } from "@/components/app/Icons";
import { Button } from "@/components/Button";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ApiError, type MetricsDoc, type Page, type PredictionLog, type Role, type User } from "@/lib/api";
import { count, dateShort, dateTime, money, moneyShort } from "@/lib/format";

type StageState = { status: "pending" | "running" | "done"; at?: string; info?: Record<string, number | string> };
type Retrain = { status: "idle" | "running" | "done" | "failed"; stages: Record<string, StageState>; result?: { version: number; algorithm: string } | null; error?: string | null };

const STAGES: [string, string][] = [
  ["gather", "Gather"],
  ["clean", "Clean"],
  ["features", "Engineer"],
  ["model", "Model"],
  ["evaluate", "Evaluate"],
];

function ModelPanel() {
  const { authed } = useAuth();
  const metrics = useApi<MetricsDoc>("/metrics");
  const [run, setRun] = useState<Retrain | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);

  const poll = useCallback(async () => {
    try {
      setRun(await authed<Retrain>("/admin/model/retrain"));
    } catch {}
  }, [authed]);

  useEffect(() => {
    poll();
  }, [poll]);

  useEffect(() => {
    if (run?.status !== "running") return;
    const t = setInterval(poll, 1500);
    return () => clearInterval(t);
  }, [run?.status, poll]);

  useEffect(() => {
    if (run?.status === "done") metrics.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.status]);

  async function retrain() {
    setMsg(null);
    try {
      setRun(await authed<Retrain>("/admin/model/retrain", { method: "POST" }));
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Could not start retraining.");
    }
  }

  async function reload() {
    setReloading(true);
    setMsg(null);
    try {
      const r = await authed<{ version: number; algorithm: string }>("/admin/model/reload", { method: "POST" });
      setMsg(`Reloaded model v${r.version} (${r.algorithm}) from disk.`);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Reload failed.");
    } finally {
      setReloading(false);
    }
  }

  const m = metrics.data;
  return (
    <section aria-labelledby="model-h" className="border border-line bg-raised">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5">
        <div>
          <h2 id="model-h" className="font-semibold">Model in production</h2>
          {m ? (
            <p className="num mt-1 text-sm text-muted">
              v{m.version} · {m.algorithm} · R² {m.metrics.r2.toFixed(3)} · RMSE {moneyShort(m.metrics.rmse)} · {dateShort(m.created_at)}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted">{metrics.loading ? "Loading…" : "No model yet."}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload} loading={reloading}>
            <IconRefresh className="h-4 w-4" /> Reload from disk
          </Button>
          <Button size="sm" onClick={retrain} loading={run?.status === "running"}>
            {run?.status === "running" ? "Retraining…" : "Retrain model"}
          </Button>
        </div>
      </div>
      <ol className="grid grid-cols-1 sm:grid-cols-5" aria-label="Pipeline stages" aria-live="polite">
        {STAGES.map(([key, label], i) => {
          const s = run?.stages?.[key]?.status ?? "pending";
          return (
            <li key={key} className={`relative border-line p-4 ${i ? "border-t sm:border-l sm:border-t-0" : ""}`}>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={`h-2.5 w-2.5 ${s === "done" ? "bg-apwa-green" : s === "running" ? "animate-pulse bg-flag" : "bg-concrete"}`}
                />
                <span className="text-sm font-medium">{label}</span>
                <span className="sr-only">: {s}</span>
              </div>
              <p className="num mt-2 text-xs text-muted">
                {s === "running" ? "running…" : s === "done" ? (run?.stages[key].at ? dateTime(run.stages[key].at!) : "done") : "waiting"}
              </p>
              {s === "running" && <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left animate-pulse bg-flag" />}
            </li>
          );
        })}
      </ol>
      {(msg || run?.status === "failed" || run?.status === "done") && (
        <p role="status" className={`border-t border-line px-5 py-3 text-sm ${run?.status === "failed" ? "text-apwa-red" : "text-muted"}`}>
          {run?.status === "failed" ? `Retraining failed: ${run.error}` : msg ?? `Retrained: model v${run?.result?.version} is now serving predictions.`}
        </p>
      )}
    </section>
  );
}

function ConfirmDelete({ user, onConfirm }: { user: User; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button size="sm" variant="ghost" aria-label={`Delete ${user.email}`}>
          <IconTrash className="h-4 w-4" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(28rem,92vw)] -translate-x-1/2 -translate-y-1/2 border border-line bg-raised p-6 text-text shadow-2xl">
          <Dialog.Title className="title text-xl">Delete {user.name}?</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm text-muted">
            This permanently removes {user.email} and their saved homes. Their prediction log stays for auditing. This cannot be undone.
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost">Keep user</Button>
            </Dialog.Close>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await onConfirm();
                setBusy(false);
                setOpen(false);
              }}
            >
              Delete user
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Users() {
  const { authed, user: me } = useAuth();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"" | Role>("");
  const query = useDebouncedValue(q, 300);
  const list = useApi<Page<User>>("/admin/users", { q: query, role }, (d) => d.items.length === 0);
  const [err, setErr] = useState<string | null>(null);

  async function changeRole(u: User, r: Role) {
    setErr(null);
    try {
      const nu = await authed<User>(`/admin/users/${u.id}/role`, { method: "PUT", body: { role: r } });
      list.setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === nu.id ? { ...x, role: nu.role } : x)) } : d));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not change the role.");
    }
  }

  async function remove(u: User) {
    setErr(null);
    try {
      await authed(`/admin/users/${u.id}`, { method: "DELETE" });
      list.reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not delete.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="flex h-11 min-w-[16rem] flex-1 items-center gap-2 border border-line-strong bg-raised px-3 focus-within:border-chalk">
          <IconSearch className="h-4 w-4 text-muted" />
          <span className="sr-only">Search users</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="h-full w-full bg-transparent outline-none" />
        </label>
        <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value as "" | Role)} className="h-11 border border-line-strong bg-raised px-2 text-sm">
          <option value="">All roles</option>
          <option value="user">Users</option>
          <option value="admin">Admins</option>
        </select>
      </div>
      {err && <p role="alert" className="text-sm text-apwa-red">{err}</p>}
      {list.error ? (
        <StateBlock kind="error" title="Users could not load." body={list.error.message} />
      ) : list.loading && !list.data ? (
        <StateBlock kind="loading" title="Loading users…" />
      ) : list.empty ? (
        <StateBlock kind="empty" title="No users match." />
      ) : (
        <div className="overflow-x-auto border border-line bg-raised">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Users</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="px-4 py-3 font-medium">Name</th>
                <th scope="col" className="px-4 py-3 font-medium">Email</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Estimates</th>
                <th scope="col" className="px-4 py-3 font-medium">Joined</th>
                <th scope="col" className="px-4 py-3 font-medium">Role</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.data!.items.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{u.name}{u.id === me?.id && <span className="ml-2 text-xs text-muted">(you)</span>}</td>
                  <td className="px-4 py-3 text-muted">{u.email}</td>
                  <td className="num px-4 py-3 text-right">{u.predictions ?? 0}</td>
                  <td className="px-4 py-3 text-muted">{dateShort(u.created_at)}</td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      disabled={u.id === me?.id}
                      onChange={(e) => changeRole(u, e.target.value as Role)}
                      className="h-9 border border-line-strong bg-raised px-2 text-sm disabled:text-muted"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="px-2 py-3 text-right">{u.id !== me?.id && <ConfirmDelete user={u} onConfirm={() => remove(u)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Logs() {
  const [email, setEmail] = useState("");
  const [zipcode, setZip] = useState("");
  const [minP, setMin] = useState("");
  const [maxP, setMax] = useState("");
  const f = useDebouncedValue({ email, zipcode: /^98\d{3}$/.test(zipcode) ? zipcode : "", min_price: minP, max_price: maxP }, 350);
  const list = useApi<Page<PredictionLog>>("/admin/predictions", { ...f, limit: 50 }, (d) => d.items.length === 0);
  const input = "h-11 border border-line-strong bg-raised px-3 text-sm";
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <input aria-label="Filter by email" placeholder="Email contains" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        <input aria-label="Filter by zipcode" placeholder="Zipcode (98xxx)" value={zipcode} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} className={`${input} num`} />
        <input aria-label="Minimum estimate" placeholder="Min estimate $" value={minP} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} className={`${input} num`} />
        <input aria-label="Maximum estimate" placeholder="Max estimate $" value={maxP} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} className={`${input} num`} />
      </div>
      {list.error ? (
        <StateBlock kind="error" title="Logs could not load." body={list.error.message} />
      ) : list.loading && !list.data ? (
        <StateBlock kind="loading" title="Loading prediction logs…" />
      ) : list.empty ? (
        <StateBlock kind="empty" title="No predictions match these filters." />
      ) : (
        <>
          <p className="num text-xs text-muted">{count(list.data!.total)} {list.data!.total === 1 ? "prediction" : "predictions"}</p>
          <div className="overflow-x-auto border border-line bg-raised">
            <table className="w-full min-w-[48rem] text-sm">
              <caption className="sr-only">All prediction logs</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-medium">When</th>
                  <th scope="col" className="px-4 py-3 font-medium">User</th>
                  <th scope="col" className="px-4 py-3 font-medium">Input</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Estimate</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Model</th>
                </tr>
              </thead>
              <tbody>
                {list.data!.items.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0 hover:bg-sunk">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{dateTime(p.created_at)}</td>
                    <td className="px-4 py-3">{p.user_email}</td>
                    <td className="num px-4 py-3 text-xs">{p.input.zipcode} · {p.input.sqft_living} ft² · {p.input.bedrooms} bd · g{p.input.grade}</td>
                    <td className="num px-4 py-3 text-right">{money(p.price)}</td>
                    <td className="num px-4 py-3 text-right text-xs">v{p.model_version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <div>
      <PageHead title="Admin" lede="Retrain the model, manage accounts, and audit every prediction." />
      <div className="space-y-8 px-5 py-6 sm:px-8">
        <ModelPanel />
        <Tabs.Root defaultValue="users">
          <Tabs.List aria-label="Admin" className="mb-6 flex gap-6 border-b border-line">
            {[["users", "Users"], ["logs", "Prediction logs"]].map(([v, l]) => (
              <Tabs.Trigger key={v} value={v} className="-mb-px h-11 border-b-2 border-transparent text-sm text-muted hover:text-text data-[state=active]:border-flag data-[state=active]:font-semibold data-[state=active]:text-text">
                {l}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="users"><Users /></Tabs.Content>
          <Tabs.Content value="logs"><Logs /></Tabs.Content>
        </Tabs.Root>
      </div>
    </div>
  );
}
