# HomeWorth: King County home valuation

A secure, full-stack AI web application. Pick a neighbourhood or drop a stake on the map, describe a house, and get a price estimate with its likely range and the six most similar nearby sales.

**Course:** Web Engineering & AI, semester project · **Instructors:** Mr. Ammar Khan & Mr. Muhammad Abdullah

**Live:** https://homeworth-web.vercel.app · **Project report:** [docs/REPORT.md](docs/REPORT.md)

| Member | Roll number |
|---|---|
| Sayyam Satti |241431|
| Hadia Naveed |241457|
| Aruj Fatima |241462|

## Problem

House prices are hard to judge from the outside. HomeWorth learns from **21,613 King County (Seattle area) sales, May 2014 – May 2015** ([Kaggle: harlfoxem/housesalesprediction](https://www.kaggle.com/datasets/harlfoxem/housesalesprediction), 21 columns), and predicts a home's sale price. It is a regression problem.

**Final model (v4, gradient boosting), scored on 4,205 held-out homes:**

| R² | MAE | RMSE | MAPE | 80% range coverage |
|---|---|---|---|---|
| 0.890 | $57,036 | $89,419 | 11.3% | 80.0% |

## Screenshots

| | |
|---|---|
| ![Hero: the house built by scrolling, valuation landing at dusk](docs/screenshots/hero-dusk.jpg) | ![Hero mid-scroll: survey callouts attach as the frame rises](docs/screenshots/hero-framing.jpg) |
| ![Workspace: estimate, range and comparables on the map](docs/screenshots/workspace.jpg) | ![Metrics: actual vs predicted from the live API](docs/screenshots/metrics.jpg) |
| ![Leaderboard (ISR): every trained model ranked by held-out RMSE, with R², MAE and RMSE](docs/screenshots/leaderboard.jpg) | ![Method page (SSG): final held-out metrics, R² 0.890, MAE $57k, RMSE $89k](docs/screenshots/evaluate.jpg) |
| ![Landing map: $/sqft heat of real sales](docs/screenshots/map-story.jpg) | |

## Architecture

```
frontend/   Next.js 16 (App Router, React 19, TypeScript, Tailwind 4)   :3000
backend/    FastAPI + scikit-learn pipeline                             :8000
gateway/    Express: public, read-only market statistics                :4000
MongoDB     users, raw_houses, listings (2dsphere), predictions,
            model_metrics, saved_properties                             :27017
```

### Rendering strategy for each page (Next.js)

| Page | Strategy | Why |
|---|---|---|
| `/` landing | **SSG** (`force-static`) | Static marketing content. Metrics come from the pipeline snapshot and market figures from the gateway, both at build time |
| `/model` method docs | **SSG** | Public, changes only when the model is retrained |
| `/leaderboard` | **ISR** (`revalidate = 60`) | Public, but must pick up newly trained models without a rebuild. Shows its regeneration time |
| `/login`, `/register` | **CSR** | Form-driven, no SEO value |
| `/app` workspace | **CSR** | Per-user data and live inference states |
| `/app/metrics`, `/app/history`, `/admin` | **CSR** | Fetched after login with the JWT |

- `src/proxy.ts`: the Next 16 proxy (formerly middleware) redirects anonymous visitors away from `/app` and `/admin`.
- `RequireAuth` in `AppShell` checks the session and the admin role on the client.

### The AI pipeline (`backend/pipeline/`)

| Stage | File | What it does |
|---|---|---|
| 1 Gather | `gather.py` | Downloads the Kaggle CSV through the Kaggle API. Validates each record with a Pydantic `RawHouse` model and logs rejected records (10 this run). Stores the data in versioned `data/raw/v<N>/` and MongoDB `raw_houses` |
| 2 Clean | `clean.py` | Normalises types and text. Missing-value policy: drop rows without price or location, impute structural fields with the zipcode median. Removes duplicates and 177 repeat sales. Removes outliers with a domain rule plus IQR on log price and log sqft. Logs before/after counts. Writes `listings` with a 2dsphere index |
| 3 Features | `features.py` | 5 engineered features. StandardScaler, log1p + scaling, and One-Hot (zipcode), all fitted on the training split only and saved with joblib |
| 4 Model | `model.py` | Ridge vs Random Forest vs HistGradientBoosting under 5-fold CV, plus quantile models for the price range |
| 5 Evaluate | `evaluate.py` | R², MAE and RMSE on an 80/20 hold-out, plus permutation importance and chart data. Stored in MongoDB `model_metrics` with version and timestamp |

### Security

- Argon2id password hashing (`pwdlib`). Passwords are never stored, logged or returned.
- OAuth2 password flow at `POST /token`. It returns a 20-minute JWT carrying the user id, role and expiry.
- Bonus: a 7-day refresh token in an httpOnly cookie (`POST /auth/refresh`).
- `Depends(get_current_user)` returns 401 on every private route for a missing, invalid or expired token.
- `require_role("admin")` returns 403 for non-admins on retrain, reload, all logs and user management.
- CORS allows only the frontend origin. Secrets live in `.env` files, which are git-ignored; `.env.example` files are provided. Failed logins get a generic error message.

### API (main routes)

| Method | Route | Access |
|---|---|---|
| POST | `/register`, `/token`, `/auth/refresh`, `/auth/logout` | public |
| GET | `/me` | user |
| POST | `/predict` | user |
| GET | `/predictions/me`, `/comps`, `/metrics`, `/metrics/{version}` | user |
| GET / POST / PUT / DELETE | `/properties`, `/properties/{id}` (full CRUD, query `q`, `sort`, `limit`, `skip`) | user |
| GET / PUT / DELETE | `/admin/users`, `/admin/users/{id}/role`, `/admin/users/{id}` | admin |
| GET | `/admin/predictions` (filters: `email`, `zipcode`, `min_price`, `max_price`) | admin |
| POST / GET | `/admin/model/retrain`, `/admin/model/reload` | admin |
| GET | `/public/leaderboard`, `/public/zipcodes`, `/health` | public |
| GET | gateway `/market/summary`, `/market/zip/{zipcode}`, `/health` | public |

Interactive docs are at http://localhost:8000/docs.

## Live deployment

| Service | URL |
|---|---|
| Frontend (Next.js) | https://homeworth-web.vercel.app |
| API (FastAPI) | https://homeworth-api.vercel.app (docs at `/docs`) |
| Gateway (Express) | https://homeworth-gateway.vercel.app |

All three run on Vercel; the database is MongoDB Atlas (free M0). Retraining the model is disabled on the hosted API (serverless functions cannot run long jobs): run `python -m pipeline.run` locally against the Atlas `MONGO_URI`, then redeploy `backend/`.

## Setup and run (Windows, PowerShell)

Prerequisites: Python 3.11+, Node 20+, MongoDB Community Server running on `localhost:27017`. To install MongoDB: `winget install MongoDB.Server`.

**1. Backend + pipeline**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env   # then set JWT_SECRET and ADMIN_PASSWORD
.venv\Scripts\python -m pipeline.run        # downloads data, trains, evaluates (~1-2 min)
.venv\Scripts\python -m app.seed_admin      # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD
.venv\Scripts\python -m pytest              # 11 API security / CRUD tests
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

**2. Gateway** (new terminal)

```powershell
cd gateway
npm install
copy .env.example .env
npm start
```

**3. Frontend** (new terminal)

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev            # http://localhost:3000
# production check: npm run build  (shows ○ static and ISR 1m for /leaderboard)
```

### Hero video

The landing hero scrubs through a generated construction video as you scroll: lot staked → slab → framing → cladding → windows → dusk. It is five 3-second clips made with Google Flow, each started from the previous clip's last frame. Wide screens show the video full-bleed. On phones (under 760 px) a 16:9 frame covering the tall screen would crop the house, so the frame is sized to the house, placed above the form, and faded into the page colour at the top and bottom.

The clips came out of Flow at 1280×720, so the frames were upscaled 2× to 2560×1440 with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (`realesr-animevideov3` model, ncnn-vulkan build). Three WebP sets are committed in `frontend/public/hero/`: `m/` (1280 px, about 4 MB) for phones, `d/` (1600 px, about 7 MB) for ordinary laptop screens and `hd/` (2560 px, about 11 MB) for high-density and large screens. The page picks one by screen width × pixel density, and loads every 8th frame first so scrolling works before the rest arrive.

To rebuild them:

1. Put the video at `assets-src/hero.mp4` (git-ignored).
2. Extract 150 frames as PNGs and upscale them:
   ```powershell
   ffmpeg -i assets-src/hero.mp4 -vf fps=150/14.83 -frames:v 150 frames/frame_%04d.png
   realesrgan-ncnn-vulkan.exe -i frames -o upscaled -n realesr-animevideov3 -s 2 -f png
   ```
3. Run `npm run frames -- path/to/upscaled` inside `frontend/` (or pass the `.mp4` directly to skip the upscale). It rewrites `public/hero/m/`, `d/` and `hd/` and keeps the `anchors` in `public/hero/manifest.json`. Those anchors are hand-measured positions (0–1) of the stakes, walls and roof that the scroll callouts attach to; re-measure them if the camera framing changes.

## Acknowledgements

- **Data:** King County house sales, via Kaggle (harlfoxem). **Map:** OpenFreeMap tiles, © OpenStreetMap contributors.
- **Libraries:** FastAPI, scikit-learn, pandas, PyMongo, pwdlib, PyJWT, Express, Next.js, React, GSAP, Lenis, Motion, MapLibre GL, Recharts, Radix UI, Tailwind CSS.
- **AI assistance:** parts of the code were written with an AI coding assistant (Claude) and reviewed by the group, as the course's integrity rules require.
