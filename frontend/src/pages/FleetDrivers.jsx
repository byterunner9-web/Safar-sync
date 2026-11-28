import { useEffect, useState } from 'react'
import { BadgeCheck, Phone, Star, TrendingUp } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, Stat, fmtMoney } from '../components/ui'
import { api } from '../lib/api'

export default function FleetDrivers() {
  const [drivers, setDrivers] = useState([])
  const [salaries, setSalaries] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([api.get('/api/drivers'), api.get('/api/salaries')])
      .then(([d, s]) => {
        setDrivers(d)
        setSalaries(s)
      })
      .catch(setError)
  }, [])

  if (error) return <ErrorBox error={error} />
  if (!drivers.length) return <Loading label="Loading drivers" />

  const avgOnTime = (drivers.reduce((s, d) => s + d.on_time_pct, 0) / drivers.length).toFixed(1)
  const pending = salaries.filter((s) => s.status !== 'paid').length

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Drivers</h1>
          <p className="mt-1 text-sm text-navy-900/55">{drivers.length} drivers · performance from trip records</p>
        </div>
        <Simulated>Demo records</Simulated>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Average on-time" value={`${avgOnTime}%`} hint="completed vs delayed trips" tone="ok" icon={TrendingUp} />
        <Stat label="Average rating" value={(drivers.reduce((s, d) => s + d.rating, 0) / drivers.length).toFixed(2)} icon={Star} />
        <Stat label="Payments pending" value={pending} tone={pending ? 'warn' : 'ok'} />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {drivers.map((d) => (
          <div key={d.id} className="card p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                {d.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  {d.name}
                  {d.active_trip && <Badge tone="info">on trip</Badge>}
                </p>
                <p className="text-xs text-navy-900/45">
                  {d.experience_years} yrs experience · {d.vehicle || 'no vehicle'}
                </p>
              </div>
              <span className="flex items-center gap-0.5 text-xs font-semibold text-amber-600">
                <Star size={12} className="fill-amber-500 text-amber-500" /> {d.rating}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-navy-900/[0.035] px-2.5 py-1.5">
                <p className="text-[10px] uppercase tracking-wide text-navy-900/40">On time</p>
                <p className="font-bold">{d.on_time_pct}%</p>
              </div>
              <div className="rounded-lg bg-navy-900/[0.035] px-2.5 py-1.5">
                <p className="text-[10px] uppercase tracking-wide text-navy-900/40">Completion</p>
                <p className="font-bold">{d.completion_pct}%</p>
              </div>
            </div>

            <div className="mt-3 space-y-1 text-xs text-navy-900/55">
              <p className="flex items-center gap-1.5">
                <BadgeCheck size={12} className="text-brand-600" /> Licence {d.license_no} · exp {d.license_expiry}
              </p>
              <p className="flex items-center gap-1.5">
                <Phone size={12} /> {d.phone}
              </p>
              <p>
                {d.trips_completed} trips ·{' '}
                {d.last_salary
                  ? `last salary ${fmtMoney(d.last_salary.net)} (${d.last_salary.status})`
                  : 'no salary record'}
              </p>
            </div>
          </div>
        ))}
      </div>

      <Note>
        On-time and completion percentages come from trip status records, not from location tracking. Location is
        never used to grade a driver in this build.
      </Note>
    </div>
  )
}
