import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, ErrorBox, Loading, Note, Simulated, Stat, fmtMoney } from '../components/ui'
import { api } from '../lib/api'

export default function FleetAnalytics() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.get('/api/analytics/fleet').then(setData).catch(setError)
  }, [])

  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading label="Crunching fleet numbers" />

  const totalKm = data.per_vehicle.reduce((s, v) => s + v.km, 0)
  const totalLitres = data.per_vehicle.reduce((s, v) => s + v.litres, 0)
  const avgKmpl = totalLitres ? (totalKm / totalLitres).toFixed(2) : '—'

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Analytics</h1>
          <p className="mt-1 text-sm text-navy-900/55">Derived from completed trips, fuel logs and expenses.</p>
        </div>
        <Simulated>Demo data</Simulated>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Distance covered" value={`${Math.round(totalKm).toLocaleString('en-IN')} km`} />
        <Stat label="Fuel used" value={`${Math.round(totalLitres).toLocaleString('en-IN')} L`} />
        <Stat label="Fleet average" value={`${avgKmpl} km/L`} tone="ok" />
        <Stat label="On-time delivery" value={`${data.on_time_pct}%`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Cost per vehicle" subtitle="Fuel spend and distance">
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.per_vehicle}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF3" vertical={false} />
                <XAxis dataKey="vehicle" tick={{ fontSize: 10, fill: '#5B6B84' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#5B6B84' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} formatter={(v) => fmtMoney(v)} />
                <Bar dataKey="cost" name="Fuel cost" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Efficiency" subtitle="km per litre by vehicle">
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.per_vehicle}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF3" vertical={false} />
                <XAxis dataKey="vehicle" tick={{ fontSize: 10, fill: '#5B6B84' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#5B6B84' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="kmpl" name="km/L" stroke="#0E9F6E" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card title="Per-vehicle breakdown" padded={false}>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Distance</th>
                <th>Fuel</th>
                <th>km/L</th>
                <th>Fuel cost</th>
                <th>Cost / km</th>
              </tr>
            </thead>
            <tbody>
              {data.per_vehicle.map((v) => (
                <tr key={v.vehicle}>
                  <td className="font-mono text-xs font-semibold">{v.vehicle}</td>
                  <td className="tabular-nums">{Math.round(v.km).toLocaleString('en-IN')} km</td>
                  <td className="tabular-nums">{v.litres} L</td>
                  <td className="tabular-nums font-semibold">{v.kmpl || '—'}</td>
                  <td className="tabular-nums">{fmtMoney(v.cost)}</td>
                  <td className="tabular-nums text-navy-900/60">
                    {v.km ? `₹${(v.cost / v.km).toFixed(2)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Note>
        Efficiency uses completed-trip distance over recorded fuel litres. Vehicles with no fuel logs show a dash
        rather than a guessed figure.
      </Note>
    </div>
  )
}
