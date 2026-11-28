import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, IndianRupee, Radio, Truck, Users } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Simulated, Stat, StatusPill, fmtMoney, fmtTime } from '../components/ui'
import { api } from '../lib/api'
import { useLive } from '../lib/live'

const PIE_COLORS = ['#1D4ED8', '#3B76F6', '#93B4FD', '#0E9F6E', '#D97706', '#DC2626']

export default function FleetOverview() {
  const { lastMessage } = useLive()
  const [data, setData] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [trips, setTrips] = useState([])
  const [alerts, setAlerts] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [o, a, t, al] = await Promise.all([
        api.get('/api/fleet/overview'),
        api.get('/api/analytics/fleet'),
        api.get('/api/trips'),
        api.get('/api/alerts'),
      ])
      setData(o)
      setAnalytics(a)
      setTrips(t)
      setAlerts(al)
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
    if (lastMessage?.type === 'alert' || lastMessage?.type === 'trip_progress') load()
  }, [lastMessage, load])

  if (loading) return <Loading label="Loading fleet" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  const active = trips.filter((t) => t.status === 'active' || t.status === 'delayed')

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">{data.org?.name || 'Fleet'} control centre</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            {data.vehicles.total} vehicles · {data.drivers.total} drivers · {active.length} live trips
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Simulated>Demo telemetry</Simulated>
          <Link to="/fleet/pipeline" className="btn-ghost">
            <Radio size={15} /> Pipeline
          </Link>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Vehicles on trip"
          value={`${data.vehicles.on_trip}/${data.vehicles.total}`}
          hint={`${data.vehicles.available} available · ${data.vehicles.maintenance} in service`}
          icon={Truck}
        />
        <Stat
          label="Active deliveries"
          value={data.trips.active}
          hint={`${data.trips.delayed} delayed · ${data.trips.completed} completed`}
          tone={data.trips.delayed ? 'warn' : 'ok'}
          icon={Radio}
        />
        <Stat
          label="Fleet spend"
          value={fmtMoney(data.money.total_expenses)}
          hint={`fuel ${fmtMoney(data.money.fuel_spend)}`}
          icon={IndianRupee}
        />
        <Stat
          label="Documents expiring"
          value={data.documents_expiring}
          hint="RC · insurance · fitness · PUC"
          tone={data.documents_expiring ? 'warn' : 'ok'}
          icon={AlertTriangle}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Revenue vs expense" subtitle="Monthly, from recorded trips and expenses">
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.monthly} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF3" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#5B6B84' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#5B6B84' }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  formatter={(v) => fmtMoney(v)}
                  contentStyle={{ borderRadius: 12, border: '1px solid #E5EAF3', fontSize: 12 }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" name="Expense" fill="#93B4FD" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center gap-4 text-xs text-navy-900/55">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-brand-600" /> Revenue {fmtMoney(data.money.revenue)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-brand-300" /> Expense {fmtMoney(data.money.total_expenses)}
            </span>
            <span className="ml-auto font-semibold text-signal-ok">Margin {fmtMoney(data.money.margin)}</span>
          </div>
        </Card>

        <Card title="Spend by category" subtitle="Where the money goes">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.expense_by_category}
                  dataKey="amount"
                  nameKey="category"
                  innerRadius={48}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {analytics.expense_by_category.map((entry, i) => (
                    <Cell key={entry.category} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => fmtMoney(v)} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-1 space-y-1 text-xs">
            {analytics.expense_by_category.map((c, i) => (
              <li key={c.category} className="flex items-center justify-between">
                <span className="flex items-center gap-2 capitalize text-navy-900/60">
                  <span className="h-2 w-2 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {c.category}
                </span>
                <span className="font-semibold tabular-nums">{fmtMoney(c.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Live trips" subtitle="Progress streamed from the pipeline" padded={false}>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Driver</th>
                  <th>Vehicle</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>ETA</th>
                </tr>
              </thead>
              <tbody>
                {trips.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <p className="font-medium">
                        {t.origin} → {t.destination}
                      </p>
                      <p className="text-xs text-navy-900/45">{t.cargo}</p>
                    </td>
                    <td className="text-navy-900/70">{t.driver}</td>
                    <td className="font-mono text-xs text-navy-900/60">{t.vehicle}</td>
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
                    <td className="text-xs text-navy-900/60">
                      {t.eta ? fmtTime(t.eta) : '—'}
                      {t.delay_min > 0 && <span className="ml-1 text-signal-warn">+{t.delay_min}m</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Route alerts" subtitle="Scoped to this fleet's corridors" padded={false}>
          <ul className="max-h-[380px] divide-y divide-navy-900/5 overflow-y-auto">
            {alerts.slice(0, 10).map((a) => (
              <li key={a.id} className="px-5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{a.title}</p>
                  <Badge tone={a.severity}>{a.severity}</Badge>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-navy-900/55">{a.message}</p>
                <p className="mt-1 text-[11px] text-navy-900/35">
                  Trip #{a.trip_id} · {fmtTime(a.created_at)}
                </p>
              </li>
            ))}
            {alerts.length === 0 && <li className="px-5 py-8 text-center text-sm text-navy-900/45">No alerts.</li>}
          </ul>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3 p-4">
          <Users size={18} className="text-brand-600" />
          <div>
            <p className="text-xs text-navy-900/45">On-time delivery</p>
            <p className="text-lg font-bold">{analytics.on_time_pct}%</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <Truck size={18} className="text-brand-600" />
          <div>
            <p className="text-xs text-navy-900/45">Fleet utilisation</p>
            <p className="text-lg font-bold">{data.utilisation_pct}%</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <Radio size={18} className="text-brand-600" />
          <div>
            <p className="text-xs text-navy-900/45">Open alerts</p>
            <p className="text-lg font-bold">{data.alerts_unread}</p>
          </div>
        </div>
      </div>

      <Note>
        Every figure above is calculated from the database, which the pipeline writes to. Trip progress and alerts
        arrive over WebSocket as the Condense transforms emit them.
      </Note>
    </div>
  )
}
