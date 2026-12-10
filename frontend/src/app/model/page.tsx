import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { TitleBlock } from "@/components/TitleBlock";
import { Footer } from "@/components/landing/Closing";
import { getMetricsSnapshot } from "@/lib/data";
import { count, dateShort, moneyShort, pct } from "@/lib/format";

/**
 * Model documentation — SSG. Public, rarely changing content rendered once
 * at build time from the pipeline's metrics snapshot.
 */
export const dynamic = "force-static";
export const metadata: Metadata = { title: "Method", description: "How HomeWorth turns 21,613 King County sales into a price, stage by stage, with the real numbers." };

function Code({ children }: { children: React.ReactNode }) {
  return <code className="num bg-sunk px-1.5 py-0.5 text-[0.85em]">{children}</code>;
}

export default function ModelPage() {
  const m = getMetricsSnapshot();
  const { gather, clean, features } = m.pipeline;
  const sections = [
    { id: "gather", title: "1 · Gather", file: "pipeline/gather.py" },
    { id: "clean", title: "2 · Clean", file: "pipeline/clean.py" },
    { id: "features", title: "3 · Engineer features", file: "pipeline/features.py" },
    { id: "model", title: "4 · Model", file: "pipeline/model.py" },
    { id: "evaluate", title: "5 · Evaluate", file: "pipeline/evaluate.py" },
    { id: "limits", title: "Limits", file: "" },
  ];

  return (
    <>
      <Navbar tone="light" />
      <div className="theme-light bg-vellum text-ink">
        <header className="mx-auto max-w-[1400px] px-5 pb-14 pt-36 sm:px-8">
          <h1 className="display max-w-[18ch] text-[length:var(--text-display)]">How the number is made.</h1>
          <p className="prose-measure mt-8 text-xl leading-relaxed text-graphite">
            HomeWorth&apos;s estimate comes from a five-stage pipeline written in Python and served by FastAPI. This page documents
            each stage with the figures from the last training run on {dateShort(m.created_at)}.
          </p>
        </header>

        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 pb-28 sm:px-8 lg:grid-cols-[14rem_1fr] lg:gap-20">
          <nav aria-label="On this page" className="lg:sticky lg:top-28 lg:self-start">
            <ol className="space-y-1 border-l border-concrete text-sm">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="-ml-px block border-l border-transparent py-1.5 pl-4 text-graphite hover:border-ink hover:text-ink">
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="min-w-0 space-y-20 text-lg leading-relaxed [&_h2]:title [&_h2]:text-[clamp(1.7rem,2.6vw,2.3rem)] [&_p]:prose-measure [&_p]:text-graphite">
            <TitleBlock
              cells={[
                { k: "R² on held-out homes", v: m.metrics.r2.toFixed(3), strong: true, span: 2 },
                { k: "Mean absolute error", v: moneyShort(m.metrics.mae), strong: true, span: 2 },
                { k: "Root mean squared error", v: moneyShort(m.metrics.rmse), strong: true, span: 2 },
                { k: "Algorithm", v: m.algorithm, span: 2 },
                { k: "Model version", v: `v${m.version}`, span: 2 },
                { k: "Test homes", v: count(m.test_rows), span: 2 },
              ]}
            />

            <section id="gather" className="scroll-mt-28 space-y-5">
              <h2>1 · Gather</h2>
              <p>
                <Code>{sections[0].file}</Code> downloads the King County house-sales dataset from Kaggle through the public Kaggle
                API: {count(gather.rows_read)} sales between May 2014 and May 2015, with {gather.columns} columns. A copy is kept in a
                versioned <Code>data/raw/v{gather.dataset_version}/</Code> folder with its SHA-256 hash.
              </p>
              <p>
                Every record is validated by a Pydantic <Code>RawHouse</Code> model: types, ranges (grade 1–13, a King County
                zipcode, coordinates inside the county), and consistency rules. Living area must equal above-ground plus basement
                area, a renovation cannot predate construction, and a sold home must have a bathroom. {gather.rows_rejected} records
                failed and were written to <Code>rejected.jsonl</Code>. The {count(gather.rows_accepted)} accepted records were stored
                in the MongoDB <Code>raw_houses</Code> collection.
              </p>
            </section>

            <section id="clean" className="scroll-mt-28 space-y-5">
              <h2>2 · Clean</h2>
              <p>
                Types and text are normalised first: zipcodes become five-character strings, dates are parsed, numeric columns are
                cast. Missing values: rows without a price or location would be dropped, since neither can be invented, and missing
                structural values would take the median of the same zipcode. This run found {clean.nulls_before} missing values.
              </p>
              <p>
                {clean.repeat_sales_removed} homes sold twice in the year. Only the latest sale is kept, so one property can never sit
                in both the training and the test set. {clean.outliers_bedroom_rule} records with more than ten bedrooms were removed
                as typos (one lists 33 bedrooms in 1,620 ft²). Finally the IQR rule (1.5 × IQR) was applied to log price and log living
                area. Both are right-skewed, so working in log space avoids trimming ordinary large homes. It removed{" "}
                {clean.outliers_iqr} more.
              </p>
              <TitleBlock
                cells={[
                  { k: "Rows before", v: count(clean.rows_before), span: 2 },
                  { k: "Rows removed", v: count(clean.rows_before - clean.rows_after), span: 2 },
                  { k: "Rows after", v: count(clean.rows_after), span: 2 },
                ]}
              />
            </section>

            <section id="features" className="scroll-mt-28 space-y-5">
              <h2>3 · Engineer features</h2>
              <p>
                Five columns are derived: <Code>house_age</Code>, <Code>was_renovated</Code>, <Code>years_since_update</Code>, the
                haversine <Code>dist_downtown_km</Code> to downtown Seattle, and <Code>sqft_per_bedroom</Code>. The same function runs
                at inference, so the API computes them identically.
              </p>
              <p>
                Three transformations follow, all fitted on the training split only: <Code>StandardScaler</Code> on the numeric
                columns, <Code>log1p</Code> then scaling on lot size, and <Code>OneHotEncoder</Code> on the {features.zipcodes}{" "}
                zipcodes. {features.input_features} input columns become {features.model_features} model features. The target is
                modelled as log(price). The fitted transformer is saved with joblib next to the model.
              </p>
            </section>

            <section id="model" className="scroll-mt-28 space-y-5">
              <h2>4 · Model</h2>
              <p>
                Three regressors are compared with 5-fold cross-validation on the {count(features.train_rows)} training homes. Each
                fold refits the preprocessing inside a scikit-learn Pipeline, so no fold sees its own validation data. The lowest
                cross-validated RMSE wins.
              </p>
              <div className="overflow-x-auto border border-line-strong">
                <table className="w-full min-w-[36rem] text-base">
                  <caption className="sr-only">Cross-validation results</caption>
                  <thead>
                    <tr className="border-b border-line-strong text-left text-sm text-graphite">
                      <th scope="col" className="px-4 py-3 font-medium">Algorithm</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">CV R²</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">CV MAE</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">CV RMSE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...m.leaderboard].sort((a, b) => a.cv_rmse - b.cv_rmse).map((r) => (
                      <tr key={r.algorithm} className="border-b border-concrete last:border-0">
                        <td className="px-4 py-3">
                          {r.algorithm}
                          {r.algorithm === m.algorithm && <span className="ml-2 bg-flag px-1.5 py-0.5 text-xs font-semibold text-ink">selected</span>}
                        </td>
                        <td className="num px-4 py-3 text-right">{r.cv_r2.toFixed(3)}</td>
                        <td className="num px-4 py-3 text-right">{moneyShort(r.cv_mae)}</td>
                        <td className="num px-4 py-3 text-right">{moneyShort(r.cv_rmse)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Two more gradient-boosting models are trained with quantile loss to give each estimate a likely range. FastAPI loads
                the model, the quantile models and the transformer once at startup (lifespan event) and keeps them in memory. Every
                call to <Code>POST /predict</Code> is logged to MongoDB with the user, input, output and timestamp.
              </p>
            </section>

            <section id="evaluate" className="scroll-mt-28 space-y-5">
              <h2>5 · Evaluate</h2>
              <p>
                One sale in five ({count(m.test_rows)} homes) was held out with a fixed random seed before anything was fitted. On
                that set the model scores R² {m.metrics.r2.toFixed(3)}: it explains {pct(m.metrics.r2, 0)} of the variation in price.
                The typical miss (MAE) is {moneyShort(m.metrics.mae)}, the RMSE {moneyShort(m.metrics.rmse)}, and the median
                percentage error {pct(m.metrics.mape)}. The likely range contained the true price for{" "}
                {pct(m.metrics.interval_coverage)} of test homes.
              </p>
              <p>
                The metrics, a sample of actual-versus-predicted points, the residual histogram and permutation feature importance
                are stored in MongoDB with the model version and timestamp. Signed-in users see them as charts on the{" "}
                <Link href="/app/metrics" className="text-chalk-ink underline">metrics page</Link>.
              </p>
            </section>

            <section id="limits" className="scroll-mt-28 space-y-5">
              <h2>Limits</h2>
              <p>
                Prices reflect sales from 2014–15, so estimates sit at that market&apos;s level, not today&apos;s. The model knows
                only what the dataset records: no interior photos, no school ratings, no condition beyond a 1–5 score. Very large or
                unusual homes were outliers in training, so the model is least reliable there. This is a student project, not an
                appraisal.
              </p>
            </section>
          </article>
        </div>
      </div>
      <Footer />
    </>
  );
}
