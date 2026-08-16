# RouteFind 🚆

Smart Indian railway journey planning. Instead of just showing the fastest
train, RouteFind recommends the best route for **your** priorities — with a
transfer-risk score, station intelligence, date-aware reasoning and
natural-language search.

## Quick start

```bash
# 1. Backend (port 5000)
cd backend && npm install && npm start

# 2. Frontend (port 5173) — proxies /api to the backend
cd frontend && npm install && npm run dev
```

Open http://localhost:5173.

### Connect your Supabase database

Copy `backend/.env.example` → `backend/.env` and fill in your project:

```bash
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

The backend reads three tables on startup:

| Table | Columns used |
|---|---|
| `stations` | `station_code`, `station_name` (+ optional `city`, `state`, `lat`, `lng`) |
| `trains` | `train_number`, `train_name`, `source`, `destination`, `distance`, `total_time` (+ optional `days`, `type`, `avg_delay_min`) |
| `train_stops` | `train_number`, `station_code`, `station_name`, `sequence`, `arrival`, `departure`, `journey_day` |

If `.env` is missing (or the load fails), it falls back to a small embedded
sample dataset so the app still runs — the header shows a **"Sample data"**
badge instead of **"LIVE · Supabase"**.

> Note: run-days are not in the original schema. If your `trains` table has a
> day column, name it `days` / `running_days` / `run_days` (values `0–6`,
> 0 = Sunday) and date-aware routing will use it; otherwise every train is
> treated as daily. Coordinates are similarly optional — nearby-station and
> fare-by-distance features degrade gracefully without them.

## Architecture

```
backend/
  src/data.js          Embedded fallback dataset (stations, trains, schedules)
  src/dataProvider.js  Loads Supabase -> transforms into engine format
  src/db.js            Supabase client (reads SUPABASE_URL / *_KEY from .env)
  src/engine.js        Routing engine (pure JS, date-aware, priority scoring)
  src/nlp.js           Natural-language query parser
  src/server.js        Express REST API

frontend/
  src/App.jsx          React UI
  src/App.css          Styling
```

The routing engine is **pure JS** and written against a thin in-memory data
layer, so any feed (Supabase / IRCTC / RailRadar) can be dropped in without
changing the routing logic.

## Deploying to Render

- **Backend**: create a Web Service pointing at `backend/`, build `npm install`,
  start `npm start`. Render injects `PORT` automatically. Add `SUPABASE_URL` and
  `SUPABASE_SERVICE_ROLE_KEY` as environment variables.
- **Frontend**: build the static site (`npm run build` in `frontend/`), and set
  `VITE_API_URL` to your hosted backend URL (see `frontend/.env.example`).

## Feature checklist

| Feature | Where |
|---|---|
| 🧠 Smart route recommendation (priority-based) | `engine.js` `PRIORITIES` + scoring |
| 🛏️ Transfer safety score | `engine.js` `safetyLabelFor` / `safetyScore` |
| 🚉 Station intelligence (old codes, renamed, nearby) | `engine.js` `aliasMap` + `nearbyStations` |
| 🔄 Alternative station routing (NDLS → NZM/ANVT/DEC) | `engine.js` `alternativeOrigins` |
| 📅 Date-aware routing (journey-day reasoning) | `engine.js` `trainRunsOnDate` / `nextDeparture` |
| ⚡ Missed-connection protection (fallbacks) | `engine.js` `findFallbacks` |
| 🗺️ Multi-transfer optimization (2+ transfers) | `engine.js` `findRoutes` BFS |
| 📊 Route comparison (fastest/safest/cheapest/least) | `engine.js` `buildResult` comparison |
| 🤖 Natural-language search | `nlp.js` `parseQuery` |
| 🧩 Explainable routing | `engine.js` `explain` → route `why[]` |

## REST API

- `GET /api/health`
- `GET /api/stations/search?q=…` — matches names, codes, old codes, renamed names
- `GET /api/stations/:code` — resolves + lists nearby stations
- `GET /api/routes?from=&to=&date=&priority=&maxChanges=&arriveBy=`
- `POST /api/nl-search` — `{ "query": "reach Bangalore before 8 AM with max 1 change" }`
- `GET /api/journey?train=&from=&to=` — full stop list for a train leg

## Notes on data

The bundled dataset is a representative sample (~40 stations, ~28 trains across
Delhi–Mumbai–Bengaluru–Chennai–Hyderabad–Ahmedabad corridors) with plausible
schedules, run-days and punctuality stats. It is intentionally illustrative —
replace `data.js` with a real feed for production use.
