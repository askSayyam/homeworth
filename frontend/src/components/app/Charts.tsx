"use client";

/** Model-performance charts (Recharts), all drawn from GET /metrics. */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MetricsDoc } from "@/lib/api";
import { money, moneyShort } from "@/lib/format";

const tick = { fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-martian)" };
const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" />;
const MAX = 2_000_000;

function Tip({ active, payload, rows }: { active?: boolean; payload?: { payload: Record<string, number> }[]; rows: [string, string, (v: number) => string][] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="border border-line bg-raised px-3 py-2 text-xs shadow-lg">
      {rows.map(([k, label, f]) => (
        <p key={k} className="flex justify-between gap-6">
          <span className="text-muted">{label}</span>
          <span className="num">{f(d[k])}</span>
        </p>
      ))}
    </div>
  );
}

export function ActualVsPredicted({ data }: { data: MetricsDoc["charts"]["scatter"] }) {
  const pts = data.filter((d) => d.actual <= MAX && d.predicted <= MAX);
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ScatterChart margin={{ top: 8, right: 12, bottom: 28, left: 8 }}>
        {grid}
        <XAxis type="number" dataKey="actual" domain={[0, MAX]} tickFormatter={moneyShort} tick={tick} name="Actual" label={{ value: "Actual sale price", position: "insideBottom", offset: -16, fill: "var(--text-muted)", fontSize: 12 }} />
        <YAxis type="number" dataKey="predicted" domain={[0, MAX]} tickFormatter={moneyShort} tick={tick} width={58} name="Predicted" />
        <ReferenceLine segment={[{ x: 0, y: 0 }, { x: MAX, y: MAX }]} stroke="var(--color-flag)" strokeDasharray="6 4" strokeWidth={1.5} ifOverflow="hidden" />
        <Tooltip content={<Tip rows={[["actual", "Actual", money], ["predicted", "Predicted", money]]} />} cursor={false} />
        <Scatter data={pts} fill="var(--color-chalk)" fillOpacity={0.5} shape="circle" isAnimationActive animationDuration={900} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

export function Residuals({ data, rmse }: { data: MetricsDoc["charts"]["scatter"]; rmse: number }) {
  const pts = data.filter((d) => d.predicted <= MAX && Math.abs(d.residual) <= 900_000);
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ScatterChart margin={{ top: 8, right: 12, bottom: 28, left: 8 }}>
        {grid}
        <XAxis type="number" dataKey="predicted" domain={[0, MAX]} tickFormatter={moneyShort} tick={tick} label={{ value: "Predicted price", position: "insideBottom", offset: -16, fill: "var(--text-muted)", fontSize: 12 }} />
        <YAxis type="number" dataKey="residual" domain={[-900_000, 900_000]} tickFormatter={(v) => (v === 0 ? "0" : moneyShort(v))} tick={tick} width={58} />
        <ReferenceArea y1={-rmse} y2={rmse} fill="var(--color-chalk)" fillOpacity={0.08} stroke="none" />
        <ReferenceLine y={0} stroke="var(--color-flag)" strokeWidth={1.5} />
        <ReferenceLine y={rmse} stroke="var(--line-strong)" strokeDasharray="3 3" label={{ value: "+RMSE", position: "insideTopRight", fill: "var(--text-muted)", fontSize: 10 }} />
        <ReferenceLine y={-rmse} stroke="var(--line-strong)" strokeDasharray="3 3" label={{ value: "−RMSE", position: "insideBottomRight", fill: "var(--text-muted)", fontSize: 10 }} />
        <Tooltip content={<Tip rows={[["predicted", "Predicted", money], ["residual", "Error", (v) => `${v >= 0 ? "+" : "−"}${money(Math.abs(v))}`]]} />} cursor={false} />
        <Scatter data={pts} shape="circle" isAnimationActive animationDuration={900}>
          {pts.map((p, i) => (
            <Cell key={i} fill={p.residual >= 0 ? "var(--color-chalk)" : "var(--color-flag)"} fillOpacity={0.5} />
          ))}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
}

/** One small bar chart per metric, comparing the algorithms the pipeline raced. */
export function MetricBars({ rows, current }: { rows: MetricsDoc["leaderboard"]; current: string }) {
  const metrics: { key: "r2" | "mae" | "rmse"; label: string; fmt: (v: number) => string; better: string }[] = [
    { key: "r2", label: "R²", fmt: (v) => v.toFixed(3), better: "higher is better" },
    { key: "mae", label: "MAE", fmt: moneyShort, better: "lower is better" },
    { key: "rmse", label: "RMSE", fmt: moneyShort, better: "lower is better" },
  ];
  const short = (a: string) => a.replace(" regression", "").replace("Gradient boosting", "Grad. boost").replace("Random forest", "Rand. forest");
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {metrics.map((m) => (
        <div key={m.key} className="min-w-0">
          <p className="text-sm font-semibold">
            {m.label} <span className="font-normal text-muted">· {m.better}</span>
          </p>
          <ResponsiveContainer width="100%" height={190}>
            <BarChart data={rows.map((r) => ({ name: short(r.algorithm), full: r.algorithm, v: r[m.key] }))} margin={{ top: 22, right: 4, bottom: 0, left: 0 }}>
              <XAxis dataKey="name" tick={{ ...tick, fontFamily: "var(--font-archivo)" }} axisLine={{ stroke: "var(--line-strong)" }} tickLine={false} interval={0} />
              <YAxis hide domain={m.key === "r2" ? [0.8, 0.9] : [0, "auto"]} />
              <Bar dataKey="v" isAnimationActive animationDuration={800} label={{ position: "top", formatter: (v: unknown) => m.fmt(Number(v)), fill: "var(--text)", fontSize: 11, fontFamily: "var(--font-martian)" }}>
                {rows.map((r) => (
                  <Cell key={r.algorithm} fill={r.algorithm === current ? "var(--color-flag)" : "var(--text)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ))}
    </div>
  );
}

export function ResidualHistogram({ data }: { data: MetricsDoc["charts"]["residual_histogram"] }) {
  const rows = data.map((d) => ({ mid: (d.from + d.to) / 2, count: d.count }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 20, left: 0 }} barCategoryGap={1}>
        {grid}
        <XAxis dataKey="mid" tickFormatter={(v) => moneyShort(Number(v))} tick={tick} interval={5} label={{ value: "Error (actual − predicted)", position: "insideBottom", offset: -12, fill: "var(--text-muted)", fontSize: 12 }} />
        <YAxis tick={tick} width={40} />
        <Tooltip content={<Tip rows={[["mid", "Error ≈", (v) => moneyShort(v)], ["count", "Homes", (v) => String(v)]]} />} cursor={{ fill: "var(--surface-sunk)" }} />
        <Bar dataKey="count" isAnimationActive>
          {rows.map((r, i) => (
            <Cell key={i} fill={r.mid >= 0 ? "var(--color-chalk)" : "var(--color-flag)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function FeatureImportance({ data }: { data: MetricsDoc["charts"]["feature_importance"] }) {
  const rows = data.slice(0, 10);
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 8 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="label" width={150} tick={{ ...tick, fontFamily: "var(--font-archivo)", fill: "var(--text)" }} axisLine={false} tickLine={false} />
        <Tooltip content={<Tip rows={[["importance", "RMSE increase (log)", (v) => v.toFixed(3)]]} />} cursor={{ fill: "var(--surface-sunk)" }} />
        <Bar dataKey="importance" fill="var(--color-stake)" isAnimationActive label={{ position: "right", formatter: (v: unknown) => Number(v).toFixed(3), fill: "var(--text-muted)", fontSize: 10, fontFamily: "var(--font-martian)" }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
