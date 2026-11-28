# Deploying the SAFAR SYNC pipeline on Condense

Everything below happens in your team's Condense workspace. The code lives in this repo; Condense builds it into
container images from Git.

**Budget used: 7 of the 10 permitted connectors.** Three custom transforms + one Kafka input + two HTTPS outputs + one Kafka DLQ output.

---

## 0. What you need

| Item | Where it comes from |
| --- | --- |
| Workspace access | Your Condense invite for Configure 2026 |
| Team prefix | Sent with your Kafka login, e.g. `byte-runners` |
| Kafka broker endpoint + SASL credentials | The Kafka management portal login from the organisers |
| A Git provider connected to Condense | Settings → Version Control (GitHub / GitLab / Bitbucket) |
| This repository pushed to that provider | Public repo is fine; the submission repo is public anyway |

Replace `<prefix>` everywhere below with your actual team prefix. **Every topic and consumer group must start
with it** — the ACL allows nothing else.

## 1. Create the topics

In the Kafka management portal, create:

| Topic | Partitions | Retention | Purpose |
| --- | --- | --- | --- |
| `<prefix>.events-raw` | 3 | 24 h | All inbound mobility events |
| `<prefix>.events-enriched` | 3 | 24 h | Validated/normalised events |
| `<prefix>.route-alerts` | 3 | 24 h | Trip-scoped alerts for delivery |
| `<prefix>.sos-alerts` | 3 | 24 h | P1/P2 breakdowns & critical SOS alerts |
| `<prefix>.events-dlq` | 3 | 24 h | Dead-letter queue for invalid events |

Consumer groups you will create implicitly: `<prefix>.backend` (API), `<prefix>.safar-enrich-*`,
`<prefix>.safar-corridor-*`.

Sanity check from your own machine before touching Condense:

```bash
python - <<'PY'
import json, os
from kafka import KafkaProducer
p = KafkaProducer(
    bootstrap_servers=os.environ["KAFKA_BOOTSTRAP_SERVERS"].split(","),
    security_protocol="SASL_SSL",
    sasl_mechanism="SCRAM-SHA-512",
    sasl_plain_username=os.environ["KAFKA_SASL_USERNAME"],
    sasl_plain_password=os.environ["KAFKA_SASL_PASSWORD"],
    value_serializer=lambda v: json.dumps(v).encode(),
)
p.send("<prefix>.events-raw", {"event_type": "gps", "event_id": "smoke-1", "lat": 13.0, "lng": 79.0})
p.flush()
print("published")
PY
```

## 2. Publish `safar-enrich` as a Custom Transform

1. **Applications → Create Application**
2. **Version control:** connect your provider, select this repository and the branch you deployed from.
3. **Application info**
   - Application Name: `safar-enrich` (lowercase only, 3–63 chars)
   - Publish as a custom: **Transform**
   - Version: `v1`
   - Expiry: maximum available
4. **Develop** — the IDE opens at the repository root. Set the application's **working directory / build context**
   to `pipeline/transforms/safar_enrich` (that folder contains its own `Dockerfile` and `requirements.txt`, so the
   build is self-contained).
5. **Configure ENVs** (runtime):

   | Variable | Value |
   | --- | --- |
   | `KAFKA_BOOTSTRAP_SERVERS` | broker host:port from the portal |
   | `KAFKA_SECURITY_PROTOCOL` | `SASL_SSL` |
   | `KAFKA_SASL_MECHANISM` | `SCRAM-SHA-512` (or whatever the portal states) |
   | `KAFKA_SASL_USERNAME` | team username |
   | `KAFKA_SASL_PASSWORD` | team password |
   | `INPUT_TOPIC` | `<prefix>.events-raw` |
   | `OUTPUT_TOPIC` | `<prefix>.events-enriched` |
   | `CONSUMER_GROUP` | `<prefix>.safar-enrich` |

6. **Build Application** → image name e.g. `safar/enrich`, tag `v1`. Watch the build log; it should finish green.
7. **Publish Application** → confirm publish-as **Transform**, version `v1`.

> The transform reads the topic names from ENVs, not from hardcoded strings, precisely so the team prefix can
> change without a rebuild. If the platform injects its own broker variables, the aliases
> `BOOTSTRAP_SERVERS`, `KAFKA_BROKERS`, `INPUT_TOPICS` and `SOURCE_TOPIC` are also accepted.

## 3. Publish `safar-corridor` as a Custom Transform

Identical steps with:

- Name `safar-corridor`
- Build context `pipeline/transforms/safar_corridor`
- `INPUT_TOPIC` = `<prefix>.events-enriched`
- `OUTPUT_TOPIC` = `<prefix>.route-alerts`
- `CONSUMER_GROUP` = `<prefix>.safar-corridor`

Optional ENVs if you want to tune behaviour without rebuilding (defaults in `corridor.py`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAX_PERPENDICULAR_KM` | 12.0 | How far off the polyline a report may sit |
| `CORROBORATION_MIN` | 3 | Reports needed to auto-confirm |

> These are read by the module's constants. To change them, set the value in `corridor.py` and republish a new
> version — Condense versions images immutably, which is a feature: the running pipeline keeps working while you
> build `v2`.

## 4. Build the pipeline canvas

Open **Pipelines** for the workspace.

### 4.1 Input connector

**Connectors → + Add Connector → Input → Apache Kafka**

| Field | Value |
| --- | --- |
| Connector name | `safar-kafka-in` |
| Input Topic | `<prefix>.events-raw` |
| Kafka Consumer Group | `<prefix>.safar-ingest` |
| Broker / auth | from the portal |
| Message format | JSON |

### 4.2 Add the transforms

On the canvas: **+ Add Transform → Custom**, choose `safar-enrich`, set input `<prefix>.events-raw`, output
`<prefix>.events-enriched`, **Deploy**. Then **+ Add Transform → Custom**, choose `safar-corridor`, input
`<prefix>.events-enriched`, output `<prefix>.route-alerts`, **Deploy**.

The canvas draws the lines itself when an output topic matches the next block's input topic. If a line is missing,
a topic name is wrong.

### 4.3 Output connector

**Connectors → + Add Connector → Output → HTTPS**

| Field | Value |
| --- | --- |
| Connector name | `safar-api-callback` |
| HTTPS URL | `https://<your-api-host>/api/pipeline/callback` |
| Input Topic | `<prefix>.route-alerts` |
| Kafka Consumer Group | `<prefix>.safar-api` |
| Method | POST, `Content-Type: application/json` |

The API accepts either a single event object or `{ "events": [ … ] }`, so no body templating is required.

## 5. Point the API at the cluster

In the backend `.env`:

```env
PIPELINE_MODE=condense
TEAM_PREFIX=<prefix>
KAFKA_BOOTSTRAP_SERVERS=<broker>:<port>
KAFKA_SECURITY_PROTOCOL=SASL_SSL
KAFKA_SASL_MECHANISM=SCRAM-SHA-512
KAFKA_SASL_USERNAME=<team user>
KAFKA_SASL_PASSWORD=<team password>
```

Restart the API. `/api/pipeline/stats` now reports `"mode": "condense"`, and the Pipeline screen stops showing the
local-mode warning.

## 6. Verify, the way the judges will

1. **Publish tester** in the `safar-enrich` application: send one record to `<prefix>.events-raw`:
   ```json
   {"event_type":"road_report","event_id":"test-1","category":"closure","lat":13.205,"lng":79.095,"severity":"medium"}
   ```
2. **Subscribe tester** on `<prefix>.events-enriched` → the record appears with `validated: true`, a `geocell`
   and `schema_version`.
3. Subscribe on `<prefix>.route-alerts` → one `route_alert` per open trip whose corridor passes near that point,
   each with `ahead_km`, `distance_from_route_km`, `corroborations` and `confirmed`.
4. Send the same `event_id` again → **nothing** is emitted. That is the dedup guard.
5. Send two more reports inside 1.5 km within 15 minutes → `confirmed` flips to `true` and severity escalates to
   `high`/`critical`.
6. In the app: driver dashboard shows the alert; a truck on an unrelated corridor shows nothing.

## 7. Access for judges

Give them, in the submission form:

- The pipeline view link from your workspace (or the workspace name plus your team ID so the organisers can grant
  read access).
- The topic names above, prefixed with your team prefix.
- A 30-second screen recording of the Kafka subscribe tester showing an event crossing
  `events-raw → events-enriched → route-alerts`.
- `PIPELINE_MODE=condense` in the deployed environment and the `/api/pipeline/stats` output showing
  `"mode": "condense"` with non-zero `processed` counts.

Never share the SASL password. Share topic names and a read-only workspace seat instead.

## 8. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Transform exits with code 2 | Missing ENV | The log prints which of bootstrap/input/output is empty |
| `TopicAuthorizationException` | Topic missing the team prefix | Recreate it as `<prefix>.<name>` |
| No messages in Subscribe | Wrong consumer group or offset preset | Use the Last/First presets; check the topic name character by character |
| Build fails on `kafka-python` | Old pin on Python 3.12 | This repo pins `kafka-python==3.0.13`; keep it |
| Alerts not reaching the app | Callback URL unreachable from Condense | It must be public HTTPS, not `localhost` |
| Pipeline shows no lines | Output topic ≠ next input topic | Fix the topic names on the blocks |

## 9. Connector budget

| # | Connector | Type |
| --- | --- | --- |
| 1 | `safar-kafka-in` | Kafka input (`<prefix>.events-raw`) |
| 2 | `safar-enrich` | Custom transform (`events-raw` → `events-enriched` + `events-dlq`) |
| 3 | `safar-corridor` | Custom transform (`events-enriched` → `route-alerts`) |
| 4 | `safar-api-callback` | HTTPS output (`route-alerts` → `/api/pipeline/callback`) |
| 5 | `safar-sos` | Custom transform (`events-enriched` → `sos-alerts`) |
| 6 | `safar-sos-callback` | HTTPS output (`sos-alerts` → `/api/pipeline/callback`) |
| 7 | `safar-dlq-out` | Kafka output (`<prefix>.events-dlq`) |

Seven of ten used. Three slots remain for future integrations (e.g., Discord/Slack webhook or geofence yard alerts).
