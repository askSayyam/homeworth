import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { TitleBlock } from "@/components/TitleBlock";
import { Footer } from "@/components/landing/Closing";
import { getLeaderboard, getMarket } from "@/lib/data";
import { count, dateTime, money, moneyShort } from "@/lib/format";

/**
 * Public model leaderboard — ISR. The page is static, but Next.js
 * regenerates it in the background at most once every 60 seconds, so a
 * retrained model appears here without a rebuild.
 */
export const revalidate = 60;
export const metadata: Metadata = { title: "Leaderboard", description: "Every HomeWorth model version and algorithm, ranked by error on held-out homes." };

export default async function LeaderboardPage() {
  const [lb, market] = await Promise.all([getLeaderboard(60), getMarket(60)]);
  const generated = new Date().toISOString();
  const best = lb.runs[0];
  const zips = market.by_zip.slice(0, 10);

  return (
    <>
      <Navbar tone="light" />
      <main className="theme-light bg-vellum text-ink">
        <header className="mx-auto max-w-[1400px] px-5 pb-12 pt-36 sm:px-8">
          <h1 className="display max-w-[16ch] text-[length:var(--text-display)]">Every model we have trained.</h1>
          <p className="prose-measure mt-8 text-xl leading-relaxed text-graphite">
            Ranked by root mean squared error on homes held out from training. Lower is better.
          </p>
          <p className="num mt-6 inline-flex flex-wrap items-center gap-x-3 gap-y-1 border border-concrete bg-paper px-3 py-2 text-xs text-graphite">
            <span className={`inline-block h-2 w-2 ${lb.live ? "bg-apwa-green" : "bg-apwa-yellow"}`} aria-hidden />
            Page regenerated {dateTime(generated)} · revalidates every 60 s · source: {lb.live ? "live API" : "build snapshot"}
          </p>
        </header>

        <section aria-labelledby="runs-h" className="mx-auto max-w-[1400px] px-5 pb-20 sm:px-8">
          <h2 id="runs-h" className="title mb-5 text-2xl">Model versions</h2>
          <div className="overflow-x-auto border border-line-strong bg-paper">
            <table className="w-full min-w-[46rem] text-base">
              <caption className="sr-only">Model versions ranked by RMSE</caption>
              <thead>
                <tr className="border-b border-line-strong text-left text-sm text-graphite">
                  <th scope="col" className="px-4 py-3 font-medium">Rank</th>
                  <th scope="col" className="px-4 py-3 font-medium">Version</th>
                  <th scope="col" className="px-4 py-3 font-medium">Algorithm</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">R²</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">MAE</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">RMSE</th>
                  <th scope="col" className="px-4 py-3 font-medium">Trained</th>
                </tr>
              </thead>
              <tbody>
                {lb.runs.map((r, i) => (
                  <tr key={r.version} className="border-b border-concrete last:border-0">
                    <td className="num px-4 py-3">{i + 1}</td>
                    <td className="num px-4 py-3">
                      v{r.version}
                      {r.is_current && <span className="ml-2 bg-flag px-1.5 py-0.5 text-xs font-semibold text-ink" style={{ fontFamily: "var(--font-sans)" }}>serving</span>}
                    </td>
                    <td className="px-4 py-3">{r.algorithm}</td>
                    <td className="num px-4 py-3 text-right">{r.metrics.r2.toFixed(3)}</td>
                    <td className="num px-4 py-3 text-right">{moneyShort(r.metrics.mae)}</td>
                    <td className="num px-4 py-3 text-right font-semibold">{moneyShort(r.metrics.rmse)}</td>
                    <td className="px-4 py-3 text-sm text-graphite">{dateTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="title mb-5 mt-16 text-2xl">The race inside the latest run</h2>
          <div className="grid gap-px border border-line-strong bg-line-strong md:grid-cols-3">
            {lb.candidates.map((c) => (
              <div key={c.algorithm} className="bg-paper p-5">
                <p className="font-semibold">
                  {c.algorithm}
                  {best && c.algorithm === best.algorithm && <span className="ml-2 text-xs font-normal text-flag-ink">selected</span>}
                </p>
                <dl className="num mt-4 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-xs text-graphite" style={{ fontFamily: "var(--font-sans)" }}>R²</dt><dd>{c.r2.toFixed(3)}</dd></div>
                  <div><dt className="text-xs text-graphite" style={{ fontFamily: "var(--font-sans)" }}>MAE</dt><dd>{moneyShort(c.mae)}</dd></div>
                  <div><dt className="text-xs text-graphite" style={{ fontFamily: "var(--font-sans)" }}>RMSE</dt><dd>{moneyShort(c.rmse)}</dd></div>
                </dl>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="market-h" className="bg-paper">
          <div className="mx-auto max-w-[1400px] px-5 py-20 sm:px-8">
            <h2 id="market-h" className="title text-2xl">The market the model learned from</h2>
            <p className="mt-2 text-graphite">
              Served by the Express market service{market.live ? "" : " (snapshot shown: the service was offline at the last regeneration)"}.
            </p>
            <TitleBlock
              className="mt-8"
              cells={[
                { k: "Sales", v: count(market.sales), strong: true, span: 2 },
                { k: "Median price", v: moneyShort(market.median_price), strong: true, span: 2 },
                { k: "Median per ft²", v: money(market.median_ppsf), strong: true, span: 2 },
              ]}
            />
            <h3 className="mt-12 font-semibold">Ten most expensive zipcodes</h3>
            <ol className="mt-4 grid gap-x-10 md:grid-cols-2">
              {zips.map((z, i) => (
                <li key={z.zipcode} className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-3 border-b border-concrete py-3">
                  <span className="num text-sm text-graphite">{i + 1}</span>
                  <span>
                    {"area" in z && z.area ? `${z.area} ` : ""}
                    <span className="num text-sm text-graphite">{z.zipcode}</span>
                  </span>
                  <span className="num">{moneyShort(z.median_price)}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
