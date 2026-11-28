import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Radio, Send, Users } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { interpolateAlong } from '../lib/geo'
import { useLive } from '../lib/live'

const CATEGORIES = [
  { key: 'closure', label: 'Road closure' },
  { key: 'congestion', label: 'Congestion' },
  { key: 'obstruction', label: 'Obstruction' },
  { key: 'fuel_price', label: 'Fuel price' },
  { key: 'parking', label: 'Parking' },
  { key: 'warehouse', label: 'Warehouse delay' },
]

const SEVERITIES = ['low', 'medium', 'high', 'critical']

export default function DriverCommunity() {
  const { lastMessage } = useLive()
  const [reports, setReports] = useState([])
  const [trip, setTrip] = useState(null)
  const [form, setForm] = useState({ category: 'closure', severity: 'medium', description: '' })
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [r, trips] = await Promise.all([api.get('/api/road-reports'), api.get('/api/trips')])
      setReports(r)
      setTrip(trips.find((t) => t.status === 'active') || trips[0] || null)
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (lastMessage?.type === 'alert' || lastMessage?.stage === 'processed') load()
  }, [lastMessage, load])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setResult(null)
    try {
      const pos = trip?.corridor?.length
        ? interpolateAlong(trip.corridor, (trip.progress_pct || 0) / 100 + 0.05)
        : { lat: 13.0, lng: 78.0 }
      const res = await api.post('/api/road-reports', {
        ...form,
        lat: pos.lat,
        lng: pos.lng,
        trip_id: trip?.id ?? null,
      })
      setResult(res)
      setForm({ ...form, description: '' })
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <Loading label="Loading community reports" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Road community</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            Reports are matched against every open corridor — not broadcast to everyone.
          </p>
        </div>
        <Simulated>Crowd reports</Simulated>
      </header>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-1" title="Report a road condition" subtitle="Two taps, minimal typing">
          <form onSubmit={submit} className="space-y-3">
            <div>
              <span className="label">What is it?</span>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    type="button"
                    key={c.key}
                    onClick={() => setForm({ ...form, category: c.key })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      form.category === c.key
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-navy-900/10 text-navy-900/60 hover:border-brand-300'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="label">Severity</span>
              <div className="flex gap-1.5">
                {SEVERITIES.map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => setForm({ ...form, severity: s })}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize transition ${
                      form.severity === s
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-navy-900/10 text-navy-900/60'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="label">Note (optional)</span>
              <textarea
                className="input min-h-[72px] resize-none"
                placeholder="Lane blocked near the toll plaza…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>

            <p className="text-[11px] text-navy-900/40">
              Location: your truck's current position on {trip ? `${trip.origin} → ${trip.destination}` : 'the corridor'}.
            </p>

            <button className="btn-primary w-full" disabled={busy}>
              <Send size={15} /> {busy ? 'Publishing…' : 'Publish report'}
            </button>
          </form>

          {result && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 size={14} /> Accepted by the pipeline
              </p>
              <p className="mt-1 leading-relaxed">
                Mode <span className="font-mono">{result.mode}</span> · {result.outputs ?? 0} downstream event(s).
                Drivers on an affected corridor get an alert; everyone else sees it here only.
              </p>
            </div>
          )}
        </Card>

        <Card className="xl:col-span-2" title="Latest reports" subtitle="Corroboration is computed on the stream" padded={false}>
          <ul className="divide-y divide-navy-900/5">
            {reports.length === 0 && (
              <li className="px-5 py-10 text-center text-sm text-navy-900/45">No reports yet.</li>
            )}
            {reports.map((r) => (
              <li key={r.id} className="flex items-start gap-3 px-5 py-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Radio size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold capitalize text-navy-900">
                      {r.category.replace('_', ' ')}
                    </p>
                    <Badge tone={r.severity}>{r.severity}</Badge>
                    {r.verified && <Badge tone="ok">confirmed</Badge>}
                    {r.status !== 'active' && <Badge tone="low">{r.status}</Badge>}
                  </div>
                  {r.description && (
                    <p className="mt-1 text-xs leading-relaxed text-navy-900/60">{r.description}</p>
                  )}
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-navy-900/35">
                    <Users size={11} /> {r.confirmations} report(s)
                    {r.corridor && <span>· {r.corridor}</span>}
                    <span>· {fmtTime(r.created_at)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Note>
        Three independent reports of the same kind within a 1.5 km grid cell and a 15-minute window escalate the
        severity automatically inside the <strong>safar-corridor</strong> transform. No moderator has to sit and watch.
      </Note>
    </div>
  )
}
