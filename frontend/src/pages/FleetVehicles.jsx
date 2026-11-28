import { useEffect, useState } from 'react'
import { FileText, Gauge, Truck } from 'lucide-react'
import LiveMap from '../components/LiveMap'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, StatusPill, fmtDate } from '../components/ui'
import { api } from '../lib/api'

export default function FleetVehicles() {
  const [vehicles, setVehicles] = useState([])
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api
      .get('/api/vehicles')
      .then((v) => {
        setVehicles(v)
        setSelected(v[0] || null)
      })
      .catch(setError)
  }, [])

  if (error) return <ErrorBox error={error} />
  if (!vehicles.length) return <Loading label="Loading vehicles" />

  const markers = vehicles
    .filter((v) => v.last_lat)
    .map((v) => ({ lat: v.last_lat, lng: v.last_lng, title: v.reg_no, message: v.status, severity: 'low' }))

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Vehicles</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            {vehicles.length} registered · documents tracked to expiry
          </p>
        </div>
        <Simulated>Demo positions</Simulated>
      </header>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Fleet positions" subtitle="Last known GPS ping per vehicle" padded={false}>
          <div className="p-4">
            <LiveMap markers={markers} height={320} zoom={7} />
          </div>
        </Card>

        {selected && (
          <Card title={selected.reg_no} subtitle={`${selected.make_model} · ${selected.year}`}>
            <dl className="space-y-2 text-sm">
              {[
                ['Type', selected.vtype],
                ['Capacity', `${selected.capacity_tons} t`],
                ['Height / width', `${selected.height_m} m / ${selected.width_m} m`],
                ['Axles', selected.axles],
                ['Fuel', selected.fuel_type],
                ['Odometer', `${Math.round(selected.odometer_km).toLocaleString('en-IN')} km`],
                ['Assigned driver', selected.driver || 'Unassigned'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between border-b border-navy-900/5 pb-1.5">
                  <dt className="text-navy-900/50">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3">
              <StatusPill status={selected.status} />
            </div>
            <div className="mt-4 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-900/40">Documents</p>
              {selected.documents.map((d) => (
                <div key={d.doc_type} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-navy-900/65">
                    <FileText size={12} /> {d.doc_type}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-navy-900/40">{fmtDate(d.expiry_date)}</span>
                    <StatusPill status={d.status} />
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      <Card title="Register" padded={false}>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Spec</th>
                <th>Driver</th>
                <th>Odometer</th>
                <th>Status</th>
                <th>Docs</th>
              </tr>
            </thead>
            <tbody>
              {vehicles.map((v) => {
                const expiring = v.documents.filter((d) => d.status !== 'valid').length
                return (
                  <tr key={v.id} className="cursor-pointer" onClick={() => setSelected(v)}>
                    <td>
                      <p className="font-semibold">{v.reg_no}</p>
                      <p className="text-xs text-navy-900/45">{v.make_model}</p>
                    </td>
                    <td className="text-xs text-navy-900/60">
                      {v.capacity_tons} t · {v.height_m} m · {v.axles} axles
                    </td>
                    <td className="text-navy-900/70">{v.driver || '—'}</td>
                    <td className="tabular-nums text-navy-900/60">
                      <span className="flex items-center gap-1">
                        <Gauge size={12} /> {Math.round(v.odometer_km).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td>
                      <StatusPill status={v.status} />
                    </td>
                    <td>
                      {expiring ? (
                        <Badge tone="warn">{expiring} need attention</Badge>
                      ) : (
                        <Badge tone="ok">all valid</Badge>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Note>
        Document status is derived from expiry dates in the database. In this build documents are metadata references
        only — no file uploads are stored. Unassigned vehicles show no driver.
      </Note>
    </div>
  )
}
