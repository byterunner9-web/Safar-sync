# SAFAR SYNC

**Every mile. Every need. In sync.**

A real-time truck mobility and fleet operations platform for **Configure 2026** (Condense × Bosch Mobility
Platforms & Solutions). Drivers get route-aware alerts, facilities, fuel and breakdown support. Fleet owners get
vehicles, drivers, documents, expenses and live ETAs. Both dashboards are fed by one **Condense** stream pipeline.

> All GPS, fuel-price, parking, queue and facility data in this build is **synthetic**. Every screen that shows
> simulated data says so. Nothing here controls a real vehicle.

---

## 1. The problem

A truck driver on the Bengaluru → Chennai corridor has six apps open and still does not know that the road ahead
is blocked. A fleet owner with 40 trucks learns about a breakdown from a phone call three hours late.

The generic fix — a group chat, or a "broadcast to everyone" alert feed — makes it worse: drivers mute the feed
because 95% of the reports are on roads they are not driving.

**SAFAR SYNC routes each report only to the trucks it actually affects**, and tells the driver *how far ahead*
the problem is and *whether other drivers are confirming it*. That routing decision is not app logic — it is a
stateful stream transform running on Condense.

## 2. What the pipeline does

```
Driver phone / telematics
        │  POST /api/road-reports  (or /parking/reports, /warehouses/{id}/queue)
        ▼
FastAPI  ──publish──►  <team-prefix>.events-raw          [Condense Kafka input connector]
                              │
                              ▼
                        safar-enrich                     [Condense custom transform]
                        validate · normalise · geocell · schema version
                              │
                              ▼
                        <team-prefix>.events-enriched
                              │
                              ▼
                        safar-corridor                   [Condense custom transform]
                        dedup by event_id · 15-min corroboration window ·
                        point-to-corridor projection · look-ahead filter ·
                        one route_alert per affected trip
                              │
                              ▼
                        <team-prefix>.route-alerts       [Condense Kafka output connector]
                              │
                              ▼
                        HTTP output connector  ──►  POST /api/pipeline/callback
                              │
                              ▼
                        Postgres update  ──►  WebSocket  ──►  driver + fleet dashboards
```

The two transforms are real containers built from this repo by Condense's Applications IDE:

| Transform | Folder | Responsibility |
| --- | --- | --- |
| `safar-enrich` | `pipeline/transforms/safar_enrich/` | Validation, vocabulary normalisation, geocell, guarantees `event_id` + `ts` |
| `safar-corridor` | `pipeline/transforms/safar_corridor/` | Stateful corridor matching, duplicate suppression, corroboration, severity escalation, per-trip routing |

Deployment steps, connector field values and ENVs: **[docs/CONDENSE_PIPELINE.md](docs/CONDENSE_PIPELINE.md)**.

### Why this is a stream problem, not a database query

Three things make it belong on a stream rather than in a request handler:

1. **State across events.** The corroboration window (3 reports, same 1.5 km geocell, 15 minutes) only exists if
   you remember previous messages.
2. **Fan-out by geometry.** One report can alert two trucks and skip a third, decided per message.
3. **Ordering and duplicates.** Kafka is at-least-once; the transform dedups by `event_id` so a replayed
   consumer restart cannot double-alert a driver.

## 3. Running it

### Backend (FastAPI + SQLite by default)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Seeds a demo fleet on first start (`SEED_ON_START=true`). API docs at <http://localhost:8000/docs>.

### Frontend (React + Vite + Tailwind)

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000, proxies /api and /ws to :8000
```

### Simulated telematics

```bash
cd backend && source .venv/bin/activate
python -m scripts.simulate --events 15 --interval 2 --scenario
```

Walks a truck along the Bengaluru → Chennai corridor, then fires a full parking / closure / warehouse scenario.

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Driver | `ravi@safarsync.in` | `SafarDemo123` |
| Fleet owner | `owner@safarsync.in` | `SafarDemo123` |
| Administrator | `admin@safarsync.in` | `SafarDemo123` |

## 4. Configuration

Copy `.env.example` to `.env`. Every value is documented there; nothing secret is committed.

| Variable | Purpose |
| --- | --- |
| `PIPELINE_MODE` | `condense` publishes to Kafka; `local` runs the identical transform modules in-process |
| `TEAM_PREFIX` | Hackathon team prefix — every topic and consumer group starts with it |
| `KAFKA_BOOTSTRAP_SERVERS` | Cluster endpoint |
| `KAFKA_SECURITY_PROTOCOL` / `KAFKA_SASL_MECHANISM` | `SASL_SSL` / `SCRAM-SHA-512` typically |
| `KAFKA_SASL_USERNAME` / `KAFKA_SASL_PASSWORD` | Team credentials (never commit) |
| `DATABASE_URL` | SQLite by default, `postgresql+psycopg://…` in deployment |
| `PIPELINE_CALLBACK_URL` | Where the HTTP output connector delivers results |

### The two modes, stated plainly

- **`PIPELINE_MODE=condense`** — the API publishes the raw event and does nothing else. All processing happens in
  the Condense transforms. Results come back over the HTTP output connector. This is the submitted pipeline.
- **`PIPELINE_MODE=local`** — development fallback for working without cluster credentials. It imports
  `pipeline/transforms/*/corridor.py` and `enrich.py` — *the same files Condense builds into containers* — and runs
  them in-process. The UI labels the mode, and `/api/pipeline/stats` reports it, so a demo never claims Condense
  processed something it did not.

## 5. Repository layout

```
backend/
  app/
    api/          auth · fleet · driver · catalog · events · pipeline · ws
    core/         config · db · security (PBKDF2 + JWT)
    models/       SQLAlchemy schema (PostgreSQL-ready)
    pipeline/geo.py   re-exports the transform's geo maths (single source of truth)
    services/     pipeline_service (publish/consume) · ws_hub · seed
  scripts/simulate.py  synthetic telematics generator
frontend/
  src/pages/      13 screens across driver, fleet owner and admin roles
  src/components/ LiveMap (Leaflet, no API key) · Layout · ui primitives
  src/lib/        api · auth · live (WebSocket) · geo
pipeline/
  transforms/safar_enrich/     Dockerfile + transform + Kafka runtime
  transforms/safar_corridor/   Dockerfile + transform + Kafka runtime
  connectors/                  connector configuration for the Condense workspace
docs/
  ARCHITECTURE.md · CONDENSE_PIPELINE.md
```

## 6. What is genuinely implemented

- JWT auth with three roles; fleet data isolated per organisation; drivers only see their own trips and salary.
- 18 tables: vehicles, drivers, documents with expiry status, trips with corridor geometry, expenses, fuel,
  salaries, facilities, parking reports, reviews, road reports, warehouses and queues, return loads, delivery
  proofs, alerts, pipeline audit log.
- Event ingest for GPS, parking, road reports, warehouse queues, fuel and breakdowns.
- WebSocket fan-out scoped by role, organisation and trip.
- Two containerised Condense transforms with dedup, windowing and corridor projection.
- Live dashboards: driver trip + alerts + facilities + community; fleet KPIs, charts, vehicle register, driver
  roster, trip tracking, analytics; admin pipeline monitor and moderation.

## 7. Honest limitations

These are real gaps, not omissions from the write-up:

- **Truck restriction routing is not connected.** No commercial-vehicle dataset is wired in, so the route planner
  explicitly refuses to call a route compliant. Distance/time/fuel are estimates from corridor geometry.
- **Live traffic and fuel prices are not connected.** Prices shown on facilities are demo strings.
- **Document uploads are metadata only.** No object storage is configured; the app stores filenames, not files.
- **Transform state is in-memory.** If the `safar-corridor` container restarts, open trips must re-register via a
  `trip_status` event. A production build would use a compacted state topic.
- **The callback endpoint is unauthenticated.** It only accepts transform-shaped payloads; a real deployment would
  add a shared secret header configured on the connector.
- **SQLite by default.** Fine for the demo; set `DATABASE_URL` for Postgres.
- **Chat is not built.** Community reporting exists; one-to-one messaging does not.
- **No road-distance routing.** Distances are polyline lengths × 1.12, which is an approximation.

## 8. Disclosures

- **AI tools:** built with an AI coding assistant (Freebuff/Buffy). It produced the FastAPI service, the React
  dashboards, the two transform modules, the seed dataset and this documentation. Everything was reviewed and
  tested by the team: the build compiles, the pipeline was exercised end to end, and the demo route below was run.
- **Reused code:** none copied from another project. Libraries are listed in `backend/requirements.txt` and
  `frontend/package.json`. Map tiles © OpenStreetMap contributors via Leaflet.
- **Data:** entirely synthetic. No real people, vehicles or location histories.
- **Licence:** MIT (see `LICENSE`).

## 9. Demo script (≈3 minutes)

1. Sign in as **Ravi (driver)** → active Bengaluru → Chennai trip, 42% complete, live map with his position.
2. Click **Simulate GPS ping** twice → progress and ETA move, fleet owner's view updates at the same time.
3. **Road community** → report a *closure*, severity *medium*. Note the response: which pipeline mode, how many
   downstream events.
4. Repeat twice more at the same spot → the third report flips the alert to **confirmed / high** because the
   corroboration window filled. That is the transform, not the UI.
5. Switch to **Meera (fleet owner)** → overview shows the same alert against trips #1 and #2, and a third truck on
   a different corridor got nothing.
6. **Pipeline** → stage topology, topic names with the team prefix, the audit log (published → processed → alert),
   and the transform's live trip/cell state.
7. **Analytics** → revenue vs expense, spend by category, km/L per vehicle.

## 10. Licence

MIT — see [LICENSE](LICENSE).
