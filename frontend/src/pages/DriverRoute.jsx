import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Fuel, Route as RouteIcon, Ruler, Truck } from 'lucide-react'
import LiveMap from '../components/LiveMap'
import { Badge, Card, Loading, Note, Simulated, Stat } from '../components/ui'
import { api } from '../lib/api'
import { corridorLengthKm } from '../lib/geo'

const PLACES = [
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
  { name: 'Vellore', lat: 12.9165, lng: 79.1325 },
  { name: 'Kolar', lat: 13.136, lng: 78.133 },
]

export default function DriverRoute() {
  const [profile, setProfile] = useState(null)
  const [trips, setTrips] = useState([])
  const [from, setFrom] = useState('Bengaluru')
  const [to, setTo] = useState('Chennai')
  const [planned, setPlanned] = useState(null)

  useEffect(() => {
    Promise.all([api.get('/api/driver/profile'), api.get('/api/trips')]).then(([p, t]) => {
      setProfile(p)
      setTrips(t)
    })
  }, [])

  const corridor = useMemo(() => {
    const exact = trips.find((t) => t.origin === from && t.destination === to)
    if (exact) return exact.corridor
    const a = PLACES.find((p) => p.name === from)
    const b = PLACES.find((p) => p.name === to)
    if (!a || !b) return []
    return [
      [a.lat, a.lng],
      [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2],
      [b.lat, b.lng],
    ]
  }, [from, to, trips])

  useEffect(() => {
    if (!corridor.length) return setPlanned(null)
    const km = corridorLengthKm(corridor) * 1.12
    setPlanned({
      km: Math.round(km),
      hours: (km / 52).toFixed(1),
      fuel: Math.round(km / 3.8),
      hasGeometry: Boolean(trips.find((t) => t.origin === from && t.destination === to)),
    })
  }, [corridor, from, to, trips])

  if (!profile) return <Loading label="Loading vehicle profile" />

  const v = profile.vehicle

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-navy-900">Smart truck route</h1>
        <p className="mt-1 text-sm text-navy-900/55">
          Vehicle-aware planning using your registered dimensions and load.
        </p>
      </header>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Plan a trip" className="xl:col-span-1">
          <div className="space-y-4">
            <label className="block">
              <span className="label">From</span>
              <select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
                {PLACES.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">To</span>
              <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
                {PLACES.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </label>

            <div className="rounded-xl bg-navy-900/[0.035] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-navy-900/45">
                <Truck size={14} /> Vehicle profile
              </div>
              {v ? (
                <dl className="grid grid-cols-2 gap-y-2 text-xs">
                  <dt className="text-navy-900/50">Vehicle</dt>
                  <dd className="text-right font-semibold">{v.reg_no}</dd>
                  <dt className="text-navy-900/50">Capacity</dt>
                  <dd className="text-right font-semibold">{v.capacity_tons} t</dd>
                  <dt className="text-navy-900/50">Height</dt>
                  <dd className="text-right font-semibold">{v.height_m} m</dd>
                  <dt className="text-navy-900/50">Axles</dt>
                  <dd className="text-right font-semibold">{v.axles}</dd>
                </dl>
              ) : (
                <p className="text-xs text-navy-900/50">No vehicle assigned.</p>
              )}
            </div>

            {planned && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 text-navy-900/70">
                    <Ruler size={14} /> Distance
                  </span>
                  <span className="font-bold">{planned.km} km</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-navy-900/8 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 text-navy-900/70">
                    <RouteIcon size={14} /> Driving time
                  </span>
                  <span className="font-bold">{planned.hours} h</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-navy-900/8 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 text-navy-900/70">
                    <Fuel size={14} /> Fuel needed
                  </span>
                  <span className="font-bold">{planned.fuel} L</span>
                </div>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-5 xl:col-span-2">
          <Card title={`${from} → ${to}`} subtitle="Corridor preview" padded={false}>
            <div className="p-4">
              <LiveMap corridor={corridor} height={400} />
            </div>
          </Card>

          <Card title="Truck restrictions" subtitle="What we can and cannot verify">
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
                <div className="text-sm">
                  <p className="font-semibold text-amber-900">Restriction data is not connected</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800/80">
                    Height, weight and axle limits need a commercial-vehicle routing provider. No such feed is wired
                    into this build, so SAFAR SYNC will never label a route as compliant or safe. The distance and
                    fuel figures are estimates from the corridor geometry.
                  </p>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-navy-900/8 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-navy-900/40">Your clearances</p>
                  <p className="text-sm font-semibold">{v ? `${v.height_m} m · ${v.capacity_tons} t · ${v.axles} axles` : '—'}</p>
                </div>
                <div className="rounded-lg border border-navy-900/8 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-navy-900/40">Live traffic</p>
                  <p className="text-sm font-semibold text-navy-900/50">Not connected</p>
                </div>
                <div className="rounded-lg border border-navy-900/8 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-navy-900/40">Community reports</p>
                  <p className="text-sm font-semibold text-signal-ok">Live via pipeline</p>
                </div>
              </div>
              <Note>
                Community road reports on this corridor do arrive in real time — check{' '}
                <span className="font-semibold">Road community</span> before you roll. Map tiles © OpenStreetMap
                contributors.
              </Note>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
