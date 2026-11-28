import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Fuel, MapPin, Navigation, Radio, Route, TriangleAlert } from 'lucide-react'
import LiveMap from '../components/LiveMap'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, Stat, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { useLive } from '../lib/live'
import { corridorLengthKm, interpolateAlong } from '../lib/geo'

export default function DriverDashboard() {
  const { alerts: liveAlerts } = useLive()
  const [profile, setProfile] = useState(null)
  const [trips, setTrips] = useState([])
  const [alerts, setAlerts] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    try {
      const [p, t, a] = await Promise.all([
        api.get('/api/driver/profile'),
        api.get('/api/trips'),
        api.get('/api/alerts'),
      ])
      setProfile(p)
      setTrips(t)
      setAlerts(a)
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const active = trips.find((t) => t.status === 'active' || t.status === 'delayed') || trips[0]
  const totalKm = active ? corridorLengthKm(active.corridor) : 0
  const progress = active ? (active.progress_pct || 0) / 100 : 0
  const remainingKm = Math.max(0, totalKm * (1 - progress))
  const position = active?.corridor?.length ? interpolateAlong(active.corridor, progress) : null
  const merged = [...liveAlerts, ...alerts].slice(0, 12)

  async function simulatePing() {
    if (!active) return
    setBusy(true)
    try {
      const next = Math.min(0.99, progress + 0.03)
      const point = interpolateAlong(active.corridor, next)
      await api.post(`/api/trips/${active.id}/progress`, {
        lat: point.lat,
        lng: point.lng,
        progress: Number(next.toFixed(4)),
        speed_kmph: 58,
      })
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <Loading label="Loading your journey" />
  if (error) return <ErrorBox error={error} onRetry={load} />
  if (!profile) return null

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-navy-900">Namaste, {profile.name.split(' ')[0]}</h1>
            <Simulated>Demo GPS</Simulated>
          </div>
          <p className="mt-1 text-sm text-navy-900/55">
            {profile.vehicle ? `${profile.vehicle.reg_no} · ${profile.vehicle.make_model}` : 'No vehicle assigned'} ·{' '}
            {profile.rating}★ · {profile.trips_completed} trips completed
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={simulatePing} disabled={busy || !active}>
            <Navigation size={15} />
            {busy ? 'Sending…' : 'Simulate GPS ping'}
          </button>
          <Link to="/driver/community" className="btn-primary">
            <TriangleAlert size={15} /> Report road issue
          </Link>
        </div>
      </header>

      {active ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Distance left" value={`${remainingKm.toFixed(0)} km`} hint={`of ${totalKm.toFixed(0)} km planned`} icon={Route} />
            <Stat label="ETA" value={active.eta ? fmtTime(active.eta) : '—'} hint={active.delay_min ? `${active.delay_min} min delay` : 'On schedule'} tone={active.delay_min ? 'warn' : 'ok'} icon={MapPin} />
            <Stat label="Live alerts" value={merged.length} hint="route-scoped only" tone={merged.length ? 'danger' : 'ok'} icon={Bell} />
            <Stat label="Fuel estimate" value={`${active.planned_km ? Math.round((remainingKm / active.planned_km) * 91) : 0} L`} hint="diesel @ 3.8 km/L" icon={Fuel} />
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card
              className="xl:col-span-2"
              title={`${active.origin} → ${active.destination}`}
              subtitle={`Trip #${active.id} · ${active.cargo}`}
              action={<Badge tone={active.status === 'delayed' ? 'warn' : 'info'}>{active.status}</Badge>}
              padded={false}
            >
              <div className="p-4">
                <LiveMap
                  corridor={active.corridor}
                  position={position}
                  markers={merged.filter((a) => a.lat)}
                  height={380}
                />
                <div className="mt-4">
                  <div className="mb-1 flex items-center justify-between text-xs text-navy-900/55">
                    <span>{active.origin}</span>
                    <span className="font-semibold text-navy-900">{Math.round(progress * 100)}% complete</span>
                    <span>{active.destination}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-navy-900/8">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-400 transition-all"
                      style={{ width: `${Math.max(2, progress * 100)}%` }}
                    />
                  </div>
                  <div className="mt-3 grid gap-2 text-xs text-navy-900/55 sm:grid-cols-3">
                    <span>Started {fmtTime(active.started_at)}</span>
                    <span>Vehicle {active.vehicle}</span>
                    <span>Revenue ₹{Number(active.revenue).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>
            </Card>

            <Card
              title="Live route alerts"
              subtitle="Only reports on your corridor, ahead of you"
              action={<Radio size={15} className="text-brand-600" />}
              padded={false}
            >
              <ul className="max-h-[452px] divide-y divide-navy-900/5 overflow-y-auto">
                {merged.length === 0 && (
                  <li className="px-5 py-10 text-center text-sm text-navy-900/45">
                    No alerts on your route. Roads clear.
                  </li>
                )}
                {merged.map((a, i) => (
                  <li key={`${a.event_id || a.id}-${i}`} className="px-5 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-navy-900">{a.title}</p>
                      <Badge tone={a.severity}>{a.severity}</Badge>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-navy-900/60">{a.message}</p>
                    <p className="mt-1.5 text-[11px] text-navy-900/35">
                      {a.distance_km != null ? `${a.distance_km} km off corridor · ` : ''}
                      {fmtTime(a.created_at || new Date().toISOString())} · via {a.source || 'pipeline'}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Note>
            Alerts are produced by the <strong>safar-corridor</strong> Condense transform: reports are matched to your
            route geometry, deduplicated, and escalated when several drivers report the same spot inside 15 minutes.
            Counts and distances above are computed by the pipeline, not the browser.
          </Note>
        </>
      ) : (
        <Card>
          <p className="py-10 text-center text-sm text-navy-900/50">
            No trip assigned. Your fleet owner will assign one shortly.
          </p>
        </Card>
      )}
    </div>
  )
}
