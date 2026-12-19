# HomeWorth: Project Report

**Course:** Web Engineering & AI, Semester Project
**Instructors:** Mr. Ammar Khan & Mr. Muhammad Abdullah

| Member | Roll number |
|---|---|
| Sayyam Satti | 241431 |
| Hadia Naveed | 241457 |
| Aruj Fatima | 241462 |

**Live website:** https://homeworth-web.vercel.app · **API docs:** https://homeworth-api.vercel.app/docs

---

## 1. Problem

HomeWorth predicts the sale price of a house in King County, Washington (the Seattle area). A user picks a neighbourhood or drops a pin on the map, describes the house, and gets a price estimate, an 80% likely range, and the six most similar nearby sales.

- **Type:** regression (the target is the sale price in US dollars).
- **Dataset:** King County house sales, May 2014 – May 2015, from Kaggle ([harlfoxem/housesalesprediction](https://www.kaggle.com/datasets/harlfoxem/housesalesprediction)). 21,613 rows and 21 columns, well above the required 1,000 rows and 5 features.

## 2. System architecture

| Part | Technology | Role |
|---|---|---|
| `frontend/` | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Recharts | User interface |
| `backend/` | FastAPI, scikit-learn, PyMongo | Authentication, prediction, metrics, CRUD, admin, and the ML pipeline |
| `gateway/` | Express (Node.js) | Public, read-only market statistics |
| Database | MongoDB (Atlas in production) | `users`, `raw_houses`, `listings`, `predictions`, `model_metrics`, `saved_properties` |

The frontend calls FastAPI for everything that needs a login, and calls the Express gateway for public market figures. All three services are deployed on Vercel and share one MongoDB Atlas database.

## 3. Frontend (Tier A)

### 3.1 Components and state

- **Reusable components** in `frontend/src/components/`, for example `Navbar`, `Button`, `FormField`, `ChartCard`, `CompCard`, `MapView`, `AuthShell`, `TitleBlock` and the chart components in `components/app/Charts.tsx`.
- **Custom hooks** in `frontend/src/hooks/`:
  - `useApi`: fetches with the JWT and returns loading, empty, error and data states.
  - `useAuth`: session, login, logout and token refresh.
  - `useDebouncedValue`, `useReducedMotion` and `useFrameSequence`.
- **State:** `useState` and `useEffect` drive the forms and API calls. Every list is rendered with a stable `key`.
- **Forms:** the login, register and estimate forms are controlled inputs. They check required fields, email format and password rules on the client and show a clear message beside each field.
- **API states:** every API call shows a loading state, an empty state and an error state.
- **Responsive layout:** Flexbox and CSS Grid, tested at phone and desktop widths.

### 3.2 Rendering strategy and why

| Page | Strategy | Justification |
|---|---|---|
| `/` landing | **SSG** (`dynamic = "force-static"`) | Public marketing content that is the same for every visitor. Built once at deploy time, so it loads fastest and search engines can index it. Its metric figures come from the pipeline's snapshot at build time. |
| `/model` method and accuracy docs | **SSG** | Public documentation that only changes when the model is retrained, which also means a redeploy. Rendering per request would add cost with no benefit. |
| `/leaderboard` | **ISR** (`revalidate = 60`) | Public, but it should pick up a newly trained model without a full rebuild. The page is regenerated at most once a minute and shows its own regeneration time, so `revalidate` is visible in practice. |
| `/login`, `/register` | **CSR** | Interactive forms with no SEO value. Validation and errors happen in the browser. |
| `/app` workspace | **CSR** | Per-user data and live inference states (loading, result, error) that depend on the signed-in user's JWT. They cannot be prerendered. |
| `/app/metrics`, `/app/history`, `/admin` | **CSR** | Fetched after login with the JWT, from protected endpoints. |

- **Server and Client Components:** `"use client"` is used only on the interactive pages and components (the forms, workspace, charts and map). The landing, model and leaderboard pages are Server Components.
- **Route protection** has two layers:
  - `src/proxy.ts` (the Next.js 16 proxy, formerly middleware) sends anonymous visitors from `/app` and `/admin` to `/login`.
  - `RequireAuth` in the app shell checks the session and the admin role on the client.
  - The real check is the JWT on every API call.

### 3.3 Data visualisation (regression)

The metrics page (`/app/metrics`) loads everything from `GET /metrics` with the user's JWT. Nothing is hard-coded.

- **Actual vs predicted** scatter plot on the held-out test homes.
- **Error residuals** plot (actual − predicted against predicted, with a ±1 RMSE band).
- **Bar charts of R², MAE and RMSE**, comparing the three algorithms the pipeline trained.
- Extra: a residual histogram and permutation feature importance.

## 4. AI pipeline (Tier B)

Each stage is its own module in `backend/pipeline/` with a docstring. `python -m pipeline.run` runs them in order, and the admin-only `POST /admin/model/retrain` endpoint can run them too.

### B1. Gathering (`gather.py`)
- Downloads the Kaggle CSV through the Kaggle API (`kagglehub`).
- Validates every record with the Pydantic `RawHouse` model. Invalid records are logged and rejected: 10 of 21,613 in the final run, written to `data/raw/v4/rejected.jsonl`.
- Stores the accepted raw data in a versioned folder `data/raw/v<N>/`, with a manifest holding row counts and a SHA-256 hash, and in the MongoDB `raw_houses` collection (21,603 records).

### B2. Cleaning (`clean.py`)

Before/after summary from the final run, which the stage also logs:

| Step | Result |
|---|---|
| Rows before cleaning | 21,603 |
| Missing values | Policy: drop rows missing price or location, because they can't be valued or placed on the map. Impute other structural fields with the zipcode median, because similar houses cluster by zipcode. This dataset had 0 nulls, so nothing was dropped or imputed. |
| Exact duplicates removed | 0 |
| Repeat sales removed | 177. The same house sold twice; only the latest sale is kept, so the test set never contains a house the model trained on. |
| Outliers removed | 405: 2 by a domain rule (more than 10 bedrooms, such as a 33-bedroom, 1,620 sqft record) and 403 by the IQR rule on log price and log living area |
| Normalisation | Column names trimmed and lower-cased; numeric columns cast to integers or floats, with bad values coerced to missing; dates parsed; zipcodes stored as 5-character strings |
| Rows after cleaning | **21,021** |

The cleaned table is written to the MongoDB `listings` collection with a GeoJSON point and a 2dsphere index. The comparable-sales search uses that index.

### B3. Feature engineering (`features.py`)
- **Five engineered features:** house age, renovation flag, years since last update, distance to downtown Seattle (haversine) and living area per bedroom.
- **Three transformations,** fitted **on the training split only**:
  1. `StandardScaler` on the numeric columns.
  2. `log1p` plus `StandardScaler` on the skewed lot size.
  3. One-Hot Encoding of the 70 zipcodes.
- **Target:** `log(price)`, because prices are right-skewed.
- **Split:** 80/20 with a fixed random seed, giving 16,816 training homes and 4,205 test homes. 18 input features become 87 model features.
- **Saving:** the fitted `ColumnTransformer` is saved with `joblib`, so `/predict` applies exactly the same transformations.

### B4. Model (`model.py`) and serving
- Three regressors are compared with 5-fold cross-validation on the training split: Ridge regression, Random Forest and Histogram Gradient Boosting. Preprocessing is refitted inside each fold, so no fold sees its own validation data.
- The lowest cross-validated RMSE wins: **gradient boosting**. Two quantile models (10th and 90th percentiles) give the 80% likely range.
- **Startup loading:** the model and transformers are loaded **once at FastAPI startup** in the `lifespan` handler (`app/main.py`) and kept on `app.state`, never per request.
- **`POST /predict`** is protected. It uses Pydantic request and response models and returns the price, the range, a confidence value (the measured coverage of the range) and the main price drivers.
- **Logging:** every prediction is saved to MongoDB `predictions` with the user, input, output, model version and timestamp.

### B5. Accuracy (`evaluate.py`)

Scored on the 4,205 held-out test homes, which were never used for training or model selection:

| Algorithm | R² | MAE | RMSE |
|---|---|---|---|
| **Gradient boosting (selected)** | **0.890** | **$57,036** | **$89,419** |
| Random forest | 0.867 | $59,912 | $98,118 |
| Ridge regression | 0.851 | $67,132 | $103,834 |

- Median percentage error is 11.3%, and the 80% range contained the true price for 80.0% of test homes.
- Results are stored in MongoDB `model_metrics` with the model version (v4) and a timestamp.
- They are served through the protected `GET /metrics` (and `/metrics/{version}`), which the dashboard charts read.

### B6. API quality
- **Full CRUD** on `saved_properties` with `GET /properties`, `POST /properties`, `GET/PUT/DELETE /properties/{id}`. It uses query parameters (`q`, `sort`, `limit`, `skip`) and path parameters.
- **Admin routes** add `GET/PUT/DELETE` on users and filtered prediction logs.
- **Custom exception handlers** (`app/errors.py`) return a consistent `{"error": {code, message}}` body with meaningful status codes: 401, 403, 404, 409, 422 and 503.

## 5. Security (Tier C)

| Requirement | Implementation |
|---|---|
| Registration | `POST /register`. Pydantic checks the email format, a unique email (a unique index, 409 on conflict) and password strength: 8+ characters with an upper-case letter, a lower-case letter, a digit and a symbol. |
| Password hashing | Argon2id with a random salt per hash (`pwdlib`). Plain passwords are never stored, logged or returned. |
| OAuth2 login | `POST /token` with `OAuth2PasswordRequestForm` (password flow). |
| JWT | Signed HS256 token that lasts 20 minutes, carrying the user id (`sub`), `role` and `exp`. The signing secret comes from the `JWT_SECRET` environment variable. |
| Protected routes | `Depends(get_current_user)` decodes and verifies the token. A missing, invalid or expired token gets 401 on `/predict`, `/metrics`, history, comparables and properties. |
| RBAC | Roles `user` and `admin`. `require_role("admin")` guards retrain, reload, all users' logs and user management, and returns 403 to non-admins. |
| Bonus | 7-day refresh token in an httpOnly cookie (`POST /auth/refresh`). |
| Hygiene | CORS allows only the frontend origin. `.env` files are git-ignored and `.env.example` files are provided. Failed logins get one generic message ("Email or password is incorrect."). |

11 automated tests in `backend/tests/test_api.py` cover these rules: weak password, duplicate email, generic login error, token contents, 401 without a token, expired and forged tokens, 403 for non-admins, prediction logging, and a CRUD round trip.

## 6. Testing and deployment
- Backend tests: `python -m pytest` in `backend/`.
- The production build shows `○` (static) for SSG pages and `ISR 1m` for `/leaderboard`.
- Deployed on Vercel: website `homeworth-web.vercel.app`, API `homeworth-api.vercel.app`, gateway `homeworth-gateway.vercel.app`. The database is MongoDB Atlas.

## 7. Limitations
- Prices reflect 2014–15 sales, not today's market.
- The model only knows what the dataset records: no interior photos, school ratings or detailed condition.
- Very large or unusual homes were removed as outliers, so estimates are least reliable for them.
- Retraining is disabled on the hosted API, because serverless functions can't run long jobs. It runs locally against the same database.

## 8. Acknowledgements
- **Dataset:** King County house sales, Kaggle (harlfoxem/housesalesprediction).
- **Map tiles:** OpenFreeMap, © OpenStreetMap contributors.
- **Libraries:** FastAPI, Pydantic, scikit-learn, pandas, NumPy, PyMongo, pwdlib, PyJWT, kagglehub, Express, Next.js, React, Recharts, MapLibre GL, GSAP, Lenis, Motion, Radix UI, Tailwind CSS.
- **AI assistance:** parts of the code and this report were written with an AI coding assistant (Claude by Anthropic) and reviewed by the group. As the course rules require, every member can explain the code they submit.
