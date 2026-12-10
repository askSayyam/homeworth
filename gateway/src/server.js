/**
 * HomeWorth gateway: a small Express service that publishes read-only,
 * aggregated market statistics computed from the cleaned `listings`
 * collection the FastAPI pipeline writes. It holds no user data and needs no
 * auth; the Next.js landing page and the ISR leaderboard read from it.
 */
import "dotenv/config";
import cors from "cors";
import express from "express";
import { MongoClient } from "mongodb";

const PORT = Number(process.env.PORT ?? 4000);
const MONGO_URI = process.env.MONGO_URI ?? "mongodb://localhost:27017";
const MONGO_DB = process.env.MONGO_DB ?? "homeworth";
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
const CACHE_MS = 60_000;

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 3000 });
const db = () => client.db(MONGO_DB);
const cache = new Map();

async function cached(key, compute) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = await compute();
  cache.set(key, { at: Date.now(), value });
  return value;
}

const median = (field) => ({ $median: { input: field, method: "approximate" } });

async function marketSummary() {
  const listings = db().collection("listings");
  const [overall] = await listings
    .aggregate([
      { $addFields: { ppsf: { $divide: ["$price", "$sqft_living"] } } },
      {
        $group: {
          _id: null,
          sales: { $sum: 1 },
          median_price: median("$price"),
          median_ppsf: median("$ppsf"),
          median_sqft: median("$sqft_living"),
          first_sale: { $min: "$date" },
          last_sale: { $max: "$date" },
          zipcodes: { $addToSet: "$zipcode" },
        },
      },
      { $addFields: { zipcodes: { $size: "$zipcodes" } } },
      { $project: { _id: 0 } },
    ])
    .toArray();

  const byZip = await listings
    .aggregate([
      { $addFields: { ppsf: { $divide: ["$price", "$sqft_living"] } } },
      {
        $group: {
          _id: "$zipcode",
          sales: { $sum: 1 },
          median_price: median("$price"),
          median_ppsf: median("$ppsf"),
          lat: { $avg: "$lat" },
          long: { $avg: "$long" },
        },
      },
      { $sort: { median_price: -1 } },
      { $project: { _id: 0, zipcode: "$_id", sales: 1, median_price: 1, median_ppsf: 1, lat: 1, long: 1 } },
    ])
    .toArray();

  const ppsfBins = await listings
    .aggregate([
      { $addFields: { ppsf: { $divide: ["$price", "$sqft_living"] } } },
      { $bucket: { groupBy: "$ppsf", boundaries: [0, 150, 200, 250, 300, 350, 400, 500, 650, 10000], default: "other", output: { sales: { $sum: 1 } } } },
      { $project: { _id: 0, from: "$_id", sales: 1 } },
    ])
    .toArray();

  return { ...overall, by_zip: byZip, ppsf_bins: ppsfBins, generated_at: new Date().toISOString() };
}

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: FRONTEND_ORIGIN, methods: ["GET"] }));

app.get("/health", async (_req, res) => {
  try {
    await db().command({ ping: 1 });
    res.json({ status: "ok", database: "up" });
  } catch {
    res.status(503).json({ status: "degraded", database: "down" });
  }
});

app.get("/market/summary", async (_req, res, next) => {
  try {
    res.set("Cache-Control", "public, max-age=60");
    res.json(await cached("summary", marketSummary));
  } catch (err) {
    next(err);
  }
});

app.get("/market/zip/:zipcode", async (req, res, next) => {
  try {
    const { zipcode } = req.params;
    if (!/^98\d{3}$/.test(zipcode)) {
      return res.status(400).json({ error: { code: "bad_zipcode", message: "Use a 5-digit King County zipcode (98xxx)." } });
    }
    const summary = await cached("summary", marketSummary);
    const row = summary.by_zip.find((z) => z.zipcode === zipcode);
    if (!row) return res.status(404).json({ error: { code: "not_found", message: `No sales recorded in ${zipcode}.` } });
    res.json(row);
  } catch (err) {
    next(err);
  }
});

app.use((_req, res) => res.status(404).json({ error: { code: "not_found", message: "No such route." } }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error("[gateway]", err.name, err.message);
  res.status(503).json({ error: { code: "database_unavailable", message: "Market data is not available right now." } });
});

if (!process.env.VERCEL) app.listen(PORT, () => console.log(`[gateway] market stats on http://localhost:${PORT}`));

export default app;
