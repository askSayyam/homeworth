"use client";

/** Metrics — CSR: fetched after login with the JWT from GET /metrics, so the
 * charts always reflect the model currently loaded in the API. */
import { useState } from "react";
import { PageHead, StateBlock } from "@/components/app/AppShell";
import { ActualVsPredicted, FeatureImportance, MetricBars, ResidualHistogram, Residuals } from "@/components/app/Charts";
import { Button } from "@/components/Button";
import { ChartCard } from "@/components/ChartCard";
import { TitleBlock } from "@/components/TitleBlock";
import { useApi } from "@/hooks/useApi";
import type { MetricsDoc } from "@/lib/api";
import { count, dateTime, moneyShort } from "@/lib/format";

export default function MetricsPage() {
  const current = useApi<MetricsDoc>("/metrics");
  const [version, setVersion] = useState<number | null>(null);
  const picked = useApi<MetricsDoc>(version ? `/metrics/${version}` : null);
  const m = (version ? picked.data : current.data) ?? null;
  const loading = current.loading || picked.loading;
  const error = current.error || picked.error;
  const history = current.data?.history ?? [];

  return (
    <div>
      <PageHead
        title="Model metrics"
        lede="How the valuation model performs on the 20% of sales it never trained on. Every chart is drawn from the live metrics API."
        actions={
          history.length > 1 && (
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">Model version</span>
              <select
                value={version ?? current.data?.version ?? ""}
                onChange={(e) => setVersion(Number(e.target.value) === current.data?.version ? null : Number(e.target.value))}
                className="h-10 border border-line-strong bg-raised px-2"
              >
                {history.map((h) => (
                  <option key={h.version} value={h.version}>
                    v{h.version} · {h.algorithm}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />
      <div className="space-y-6 px-5 py-6 sm:px-8">
        {error ? (
          <StateBlock kind="error" title="Metrics could not load." body={error.message} action={<Button variant="secondary" size="sm" onClick={current.reload}>Try again</Button>} />
        ) : loading && !m ? (
          <StateBlock kind="loading" title="Loading the latest evaluation…" />
        ) : !m ? (
          <StateBlock kind="empty" title="No metrics yet." body="An admin needs to run the training pipeline once." />
        ) : (
          <>
            <TitleBlock
              cells={[
                { k: "R²", v: m.metrics.r2.toFixed(3), strong: true, span: 2 },
                { k: "MAE", v: moneyShort(m.metrics.mae), strong: true, span: 2 },
                { k: "RMSE", v: moneyShort(m.metrics.rmse), strong: true, span: 2 },
                { k: "Model", v: `v${m.version} · ${m.algorithm}`, span: 2 },
                { k: "Test homes", v: count(m.test_rows) },
                { k: "MAPE", v: `${(m.metrics.mape * 100).toFixed(1)}%` },
                { k: "Range coverage", v: `${(m.metrics.interval_coverage * 100).toFixed(1)}%` },
                { k: "Evaluated", v: dateTime(m.created_at) },
              ]}
            />
            <div className="grid gap-6 2xl:grid-cols-2">
              <ChartCard
                title="Does the model land on the real price?"
                read="Each dot is a test home. Dots on the pink line were predicted exactly; the spread around it is the error."
                note={`${m.charts.scatter.length} sampled test homes · axes capped at $2M`}
              >
                <ActualVsPredicted data={m.charts.scatter} />
              </ChartCard>
              <ChartCard
                title="Where does it miss, and by how much?"
                read="Error for each test home against its predicted price. Blue: sold for more than predicted. Pink: for less. The band is ±1 RMSE."
                note="Residual = actual − predicted"
              >
                <Residuals data={m.charts.scatter} rmse={m.metrics.rmse} />
              </ChartCard>
            </div>
            <ChartCard
              title="How it compares with the other models we trained"
              read="R², MAE and RMSE on the held-out set for each algorithm in the pipeline's race. Pink is the model in production."
            >
              <MetricBars rows={m.leaderboard} current={m.algorithm} />
            </ChartCard>
            <div className="grid gap-6 2xl:grid-cols-2">
              <ChartCard title="How are the errors distributed?" read="Most misses are small and roughly balanced on either side of zero." note="1st–99th percentile of residuals">
                <ResidualHistogram data={m.charts.residual_histogram} />
              </ChartCard>
              <ChartCard title="What the model relies on most" read="Permutation importance: how much worse the model gets when one input is shuffled." note="1,500 test homes, 5 repeats">
                <FeatureImportance data={m.charts.feature_importance} />
              </ChartCard>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
