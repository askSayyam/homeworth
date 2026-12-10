import { Navbar } from "@/components/Navbar";
import { SmoothScroll } from "@/components/SmoothScroll";
import { Close, Footer, Proof } from "@/components/landing/Closing";
import { CompsStory } from "@/components/landing/CompsStory";
import { FieldBook } from "@/components/landing/FieldBook";
import { HeroScroll } from "@/components/landing/HeroScroll";
import { MapStory } from "@/components/landing/MapStory";
import { getMarket, getMetricsSnapshot } from "@/lib/data";

/**
 * Landing page — SSG. Rendered once at build time: the metrics come from
 * the pipeline snapshot and the market figures from the Express gateway
 * (or its snapshot). Fastest possible load and fully crawlable.
 */
export const dynamic = "force-static";

export default async function Home() {
  const m = getMetricsSnapshot();
  const market = await getMarket(false);
  const zips = [...market.by_zip].sort((a, b) => b.median_ppsf - a.median_ppsf);

  return (
    <>
      <SmoothScroll />
      <Navbar />
      <main>
        <HeroScroll />
        <FieldBook m={m} />
        <MapStory top={zips[0]} bottom={zips[zips.length - 1]} medianPpsf={market.median_ppsf} sales={market.sales} />
        <CompsStory coverage={m.metrics.interval_coverage} />
        <Proof m={m} />
        <Close />
      </main>
      <Footer />
    </>
  );
}
