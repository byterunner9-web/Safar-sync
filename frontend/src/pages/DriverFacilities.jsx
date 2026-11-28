import { useCallback, useEffect, useState } from 'react'
import { Clock, Fuel, MapPin, Phone, Star, Wrench } from 'lucide-react'
import LiveMap from '../components/LiveMap'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { interpolateAlong } from '../lib/geo'
import { useLive } from '../lib/live'

const TYPES = [
  { key: '', label: 'All', icon: MapPin },
  { key: 'parking', label: 'Parking', icon: MapPin },
  { key: 'fuel', label: 'Fuel', icon: Fuel },
  { key: 'restaurant', label: 'Food', icon: Clock },
  { key: 'rest', label: 'Rest stops', icon: Clock },
  { key: 'repair', label: 'Repair', icon: Wrench },
  { key: 'towing', label: 'Towing', icon: Wrench },
]

export default function DriverFacilities() {
  const { lastMessage } = useLive()
  const [type, setType] = useState('')
  const [items, setItems] = useState([])
  const [trip, setTrip] = useState(null)
  const [error, setError] = useState(null)
  const [reporting, setReporting] = useState(null)
  const [spaces, setSpaces] = useState(0)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const trips = await api.get('/api/trips')
      const active = trips.find((t) => t.status === 'active') || trips[0]
      setTrip(active || null)
      const pos = active?.corridor?.length ? interpolateAlong(active.corridor, (active.progress_pct || 0) / 100) : null
      const query = new URLSearchParams()
      if (type) query.set('ftype', type)
      if (pos) {
        query.set('lat', pos.lat)
        query.set('lng', pos.lng)
      }
      const list = await api.get(`/api/facilities?${query.toString()}`)
      setItems(list)
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [type])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (lastMessage?.type === 'warehouse_queue') load()
  }, [lastMessage, load])

  const pos = trip?.corridor?.length ? interpolateAlong(trip.corridor, (trip.progress_pct || 0) / 100) : null

  async function submitReport() {
    try {
      const res = await api.post('/api/parking/reports', {
        facility_id: reporting.id,
        available_spaces: Number(spaces),
        note: 'Driver report',
      })
      setNotice(`${reporting.name}: ${res.status} reported. ${res.outputs ?? 0} pipeline output(s).`)
      setReporting(null)
      setSpaces(0)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  if (loading) return <Loading label="Finding facilities on your corridor" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Nearby facilities</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            Distances measured from your truck's last position{trip ? ` on ${trip.origin} → ${trip.destination}` : ''}.
          </p>
        </div>
        <Simulated>Demo listings</Simulated>
      </header>

      <div className="flex flex-wrap gap-2">
        {TYPES.map(({ key, label, icon: Icon }) => (
          <button
            key={key || 'all'}
            onClick={() => setType(key)}
            className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              type === key
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-navy-900/10 bg-white text-navy-900/65 hover:border-brand-300'
            }`}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="On the map" padded={false}>
          <div className="p-4">
            <LiveMap
              corridor={trip?.corridor || []}
              position={pos}
              sites={items}
              height={340}
            />
          </div>
        </Card>

        <Card title="Freshness matters" subtitle="Reported data is timestamped, never presented as guaranteed">
          <div className="space-y-3 text-xs leading-relaxed text-navy-900/60">
            <p>
              Parking availability here comes from driver reports and this demo dataset. A report older than a few
              hours is shown with its timestamp so you can judge it.
            </p>
            <p>
              Your parking reports publish to <span className="font-mono text-[11px]">events-raw</span>, pass through
              both transforms, and alert other drivers only if the facility sits on their corridor.
            </p>
            <Note>Phone numbers open your device dialler; you confirm the call.</Note>
          </div>
        </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((f) => (
          <div key={f.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-navy-900">{f.name}</p>
                <p className="mt-0.5 text-xs text-navy-900/45">
                  {f.type} · {f.highway} · {f.city}
                </p>
              </div>
              {f.distance_km != null && <Badge tone="info">{f.distance_km} km</Badge>}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-navy-900/55">
              <span className="flex items-center gap-1">
                <Star size={12} className="text-amber-500" /> {f.quality_score} ({f.reviews_count})
              </span>
              <span className="flex items-center gap-1">
                <Clock size={12} /> {f.hours}
              </span>
              {f.price_info && <span className="font-medium text-navy-900/70">{f.price_info}</span>}
            </div>

            {f.parking && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-navy-900/[0.035] px-3 py-2 text-xs">
                <span className="text-navy-900/55">Parking</span>
                <span className="flex items-center gap-2">
                  <Badge tone={f.parking.status === 'FULL' ? 'danger' : 'ok'}>{f.parking.status}</Badge>
                  <span className="tabular-nums text-navy-900/60">{f.parking.available_spaces} free</span>
                </span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {f.phone && (
                <a href={`tel:${f.phone.replace(/\s/g, '')}`} className="btn-ghost !px-3 !py-1.5 !text-xs">
                  <Phone size={12} /> Call
                </a>
              )}
              <button
                className="btn-ghost !px-3 !py-1.5 !text-xs"
                onClick={() => {
                  setReporting(f)
                  setSpaces(0)
                }}
              >
                Report parking
              </button>
              <span className="ml-auto self-center text-[10px] text-navy-900/35">
                updated {fmtTime(f.last_update)}
              </span>
            </div>

            {reporting?.id === f.id && (
              <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
                <p className="mb-2 text-xs font-semibold text-navy-900">Free truck spaces right now</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    max="80"
                    className="input !py-1.5"
                    value={spaces}
                    onChange={(e) => setSpaces(e.target.value)}
                  />
                  <button className="btn-primary !px-3 !py-1.5 !text-xs" onClick={submitReport}>
                    Submit
                  </button>
                  <button className="btn-ghost !px-3 !py-1.5 !text-xs" onClick={() => setReporting(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <p className="col-span-full py-8 text-center text-sm text-navy-900/45">No facilities of this type nearby.</p>
        )}
      </div>
    </div>
  )
}
