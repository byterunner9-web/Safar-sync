import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import LiveMap from '../components/LiveMap'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, StatusPill, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { interpolateAlong } from '../lib/geo'
import { useLive } from '../lib/live'

export default function FleetTrips() {
  const { lastMessage } = useLive()
  const [trips, setTrips] = useState([])
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const t = await api.get('/api/trips')
      setTrips(t)
      setSelected((prev) => prev || t.find((x) => x.status === 'active') || t[0] || null)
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
    if (lastMessage?.type === 'trip_progress' || lastMessage?.type === 'trip_status') load()
  }, [lastMessage, load])

  if (loading) return <Loading label="Loading trips" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  const shown = filter ? trips.filter((t) => t.status === filter) : trips
  const position = selected?.corridor?.length
    ? interpolateAlong(selected.corridor, (selected.progress_pct || 0) / 100)
    : null

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Trips & live tracking</h1>
          <p className="mt-1 text-sm text-navy-900/55">Select a trip to follow its corridor.</p>
        </div>
        <div className="flex items-center gap-2">
          <Simulated>Simulated GPS</Simulated>
          <button className="btn-ghost" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {['', 'active', 'delayed', 'planned', 'completed'].map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setFilter(s)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === s
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-navy-900/10 bg-white text-navy-900/65 hover:border-brand-300'
            }`}
          >
            {s || 'All trips'}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={selected ? `${selected.origin} → ${selected.destination}` : 'Map'} subtitle={selected ? `Trip #${selected.id} · ${selected.driver} · ${selected.vehicle}` : ''} padded={false}>
          <div className="p-4">
            <LiveMap corridor={selected?.corridor || []} position={position} height={380} />
            {selected && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                {[
                  ['Progress', `${Math.round(selected.progress_pct)}%`],
                  ['ETA', selected.eta ? fmtTime(selected.eta) : '—'],
                  ['Planned', `${selected.planned_km} km`],
                  ['Cargo', selected.cargo],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-navy-900/[0.035] px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-navy-900/40">{k}</p>
                    <p className="truncate font-semibold">{v}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card title="Trips" padded={false}>
          <ul className="max-h-[520px] divide-y divide-navy-900/5 overflow-y-auto">
            {shown.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => setSelected(t)}
                  className={`w-full px-4 py-3 text-left transition hover:bg-brand-50/50 ${
                    selected?.id === t.id ? 'bg-brand-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {t.origin} → {t.destination}
                    </p>
                    <StatusPill status={t.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-navy-900/45">
                    {t.driver} · {t.vehicle}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-navy-900/10">
                      <div className="h-full bg-brand-600" style={{ width: `${t.progress_pct}%` }} />
                    </div>
                    <span className="text-[11px] tabular-nums text-navy-900/50">{Math.round(t.progress_pct)}%</span>
                  </div>
                  {t.delay_min > 0 && (
                    <p className="mt-1">
                      <Badge tone="warn">+{t.delay_min} min delay</Badge>
                    </p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Note>
        Progress updates arrive when the driver's device (or the simulator) publishes a GPS event. Without a GPS ping
        the trip stays where it was — the system never invents movement.
      </Note>
    </div>
  )
}
