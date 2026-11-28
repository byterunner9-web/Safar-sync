import { useCallback, useEffect, useState } from 'react'
import { Fuel, LifeBuoy, Plus, Wallet } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, StatusPill, fmtDate, fmtMoney, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { useLive } from '../lib/live'

export default function DriverTrips() {
  const { lastMessage } = useLive()
  const [trips, setTrips] = useState([])
  const [salaries, setSalaries] = useState([])
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [fuel, setFuel] = useState({ litres: 60, price_per_litre: 92.1, odometer_km: 0 })
  const [msg, setMsg] = useState('')
  const [help, setHelp] = useState(null)

  const load = useCallback(async () => {
    try {
      const [t, s, p] = await Promise.all([
        api.get('/api/trips'),
        api.get('/api/salaries'),
        api.get('/api/driver/profile'),
      ])
      setTrips(t)
      setSalaries(s)
      setProfile(p)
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
    if (lastMessage?.type === 'expense') load()
  }, [lastMessage, load])

  const active = trips.find((t) => t.status === 'active' || t.status === 'delayed')

  async function logFuel(e) {
    e.preventDefault()
    if (!active) return
    try {
      const res = await api.post('/api/fuel-logs', {
        trip_id: active.id,
        vehicle_id: active.vehicle_id,
        litres: Number(fuel.litres),
        price_per_litre: Number(fuel.price_per_litre),
        odometer_km: Number(fuel.odometer_km || 0),
        station: 'Highway fuel stop',
      })
      setMsg(`Fuel logged · ${res.total} added to trip expenses`)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  async function requestHelp() {
    if (!active) return
    try {
      const res = await api.post('/api/breakdowns', {
        lat: active.origin_coords[0] + 0.4,
        lng: active.origin_coords[1] + 0.9,
        problem: 'Engine overheating warning',
        trip_id: active.id,
        note: 'Demo breakdown request',
      })
      setHelp(res.nearby_help || [])
    } catch (err) {
      setError(err)
    }
  }

  if (loading) return <Loading label="Loading trips" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">My trips & fuel</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            {profile?.trips_completed} completed · {profile?.on_time_pct}% on time · {profile?.rating}★ rating
          </p>
        </div>
        <Simulated>Demo expenses</Simulated>
      </header>

      {msg && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">{msg}</p>}

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Trip history" padded={false}>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Trip</th>
                  <th>Route</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {trips.map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono text-xs text-navy-900/50">#{t.id}</td>
                    <td>
                      <p className="font-medium">
                        {t.origin} → {t.destination}
                      </p>
                      <p className="text-xs text-navy-900/45">
                        {t.cargo} · {t.planned_km} km
                      </p>
                    </td>
                    <td>
                      <StatusPill status={t.status} />
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-navy-900/10">
                          <div className="h-full bg-brand-600" style={{ width: `${t.progress_pct}%` }} />
                        </div>
                        <span className="tabular-nums text-xs text-navy-900/55">{Math.round(t.progress_pct)}%</span>
                      </div>
                    </td>
                    <td className="tabular-nums">{fmtMoney(t.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="Log a fuel purchase" subtitle={active ? `Trip #${active.id}` : 'No active trip'}>
            <form onSubmit={logFuel} className="space-y-3">
              <label className="block">
                <span className="label">Litres</span>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={fuel.litres}
                  onChange={(e) => setFuel({ ...fuel, litres: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="label">Price per litre (₹)</span>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  value={fuel.price_per_litre}
                  onChange={(e) => setFuel({ ...fuel, price_per_litre: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="label">Odometer (km)</span>
                <input
                  className="input"
                  type="number"
                  value={fuel.odometer_km}
                  onChange={(e) => setFuel({ ...fuel, odometer_km: e.target.value })}
                />
              </label>
              <button className="btn-primary w-full" disabled={!active}>
                <Plus size={15} /> Save purchase
              </button>
            </form>
          </Card>

          <Card title="Breakdown assistance">
            <button className="btn-danger w-full" onClick={requestHelp} disabled={!active}>
              <LifeBuoy size={15} /> Request roadside help
            </button>
            {help && (
              <ul className="mt-3 space-y-2 text-xs">
                {help.map((h) => (
                  <li key={h.id} className="flex items-center justify-between rounded-lg bg-navy-900/[0.035] px-3 py-2">
                    <span>
                      <span className="font-semibold">{h.name}</span>
                      <span className="block text-navy-900/45">{h.distance_km} km · {h.hours}</span>
                    </span>
                    <a href={`tel:${h.phone.replace(/\s/g, '')}`} className="btn-ghost !px-2.5 !py-1 !text-[11px]">
                      Call
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <Note>Your request is published as a breakdown event so the fleet owner sees it immediately.</Note>
          </Card>
        </div>
      </div>

      <Card title="Salary & payments" subtitle="Only you and your fleet owner can see this" padded={false}>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Period</th>
                <th>Base</th>
                <th>Deductions</th>
                <th>Net</th>
                <th>Status</th>
                <th>Paid on</th>
              </tr>
            </thead>
            <tbody>
              {salaries.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.period}</td>
                  <td className="tabular-nums">{fmtMoney(s.base)}</td>
                  <td className="tabular-nums text-navy-900/50">−{fmtMoney(s.deductions)}</td>
                  <td className="tabular-nums font-semibold">{fmtMoney(s.net)}</td>
                  <td>
                    <Badge tone={s.status === 'paid' ? 'ok' : 'warn'}>{s.status}</Badge>
                  </td>
                  <td className="text-navy-900/55">{fmtDate(s.paid_on)}</td>
                </tr>
              ))}
              {salaries.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-navy-900/45">
                    No salary records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-[11px] text-navy-900/35">
        Last pipeline update {fmtTime(new Date().toISOString())} · all monetary values are demo data.
      </p>
    </div>
  )
}
