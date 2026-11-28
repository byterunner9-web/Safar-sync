import { useCallback, useEffect, useState } from 'react'
import { Activity, ArrowRight, Play, Radio, Server, Zap } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Stat } from '../components/ui'
import { api } from '../lib/api'
import { useLive } from '../lib/live'

const KIND_STYLE = {
  app: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  condense: 'border-brand-200 bg-brand-50 text-brand-800',
  transform: 'border-violet-200 bg-violet-50 text-violet-800',
}

export default function PipelineMonitor() {
  const { events: liveEvents, status } = useLive()
  const [stats, setStats] = useState(null)
  const [events, setEvents] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([api.get('/api/pipeline/stats'), api.get('/api/pipeline/events?limit=40')])
      setStats(s)
      setEvents(e)
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(load, 6000)
    return () => clearInterval(timer)
  }, [load])

  async function runDemo() {
    setBusy(true)
    setMessage('')
    try {
      const res = await api.post('/api/pipeline/demo', {})
      setMessage(`Published ${res.events} events through the pipeline (trip #${res.trip_id}).`)
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (error) return <ErrorBox error={error} onRetry={load} />
  if (!stats) return <Loading label="Reading pipeline state" />

  const isCondense = stats.mode === 'condense'

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Pipeline monitor</h1>
          <p className="mt-1 text-sm text-navy-900/55">
            Team prefix <span className="font-mono text-navy-900">{stats.team_prefix}</span> · socket {status}
          </p>
        </div>
        <button className="btn-primary" onClick={runDemo} disabled={busy}>
          <Play size={15} /> {busy ? 'Publishing…' : 'Run demo scenario'}
        </button>
      </header>

      <div
        className={`rounded-xl border px-4 py-3 text-sm ${
          isCondense
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        <p className="font-semibold">
          {isCondense ? 'Condense mode — events are published to Kafka' : 'Local mode — transform code runs in-process'}
        </p>
        <p className="mt-1 text-xs leading-relaxed opacity-80">
          {isCondense
            ? 'The backend publishes to the raw topic; Condense consumes it, runs both custom transforms, and delivers results back over its HTTP output connector.'
            : 'This build is running without cluster credentials, so the same two transform modules that Condense builds into containers are executed inside the API process. Switch PIPELINE_MODE=condense and set the Kafka variables to move the identical logic onto the cluster.'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Events published" value={stats.counts.published} icon={Zap} />
        <Stat label="Processed" value={stats.counts.processed} hint={`avg ${stats.avg_latency_ms} ms`} icon={Activity} tone="ok" />
        <Stat label="Alerts routed" value={stats.counts.alerts} hint="trip-scoped" icon={Radio} tone="info" />
        <Stat
          label="Transform state"
          value={`${stats.transform_state.open_trips} trips`}
          hint={`${stats.transform_state.tracked_cells} geocells tracked`}
          icon={Server}
        />
      </div>

      <Card title="Pipeline topology" subtitle="Deployed blocks and the topics between them">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-stretch">
          {stats.stages.map((stage, i) => (
            <div key={stage.name} className="flex flex-1 items-center gap-2">
              <div className={`flex-1 rounded-xl border p-3 ${KIND_STYLE[stage.kind] || KIND_STYLE.app}`}>
                <p className="text-[10px] font-bold uppercase tracking-wider opacity-70">{stage.kind}</p>
                <p className="mt-0.5 text-sm font-semibold leading-tight">{stage.name}</p>
                <p className="mt-1 break-all font-mono text-[10px] opacity-70">{stage.detail}</p>
              </div>
              {i < stats.stages.length - 1 && (
                <ArrowRight size={16} className="hidden shrink-0 text-navy-900/25 lg:block" />
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(stats.topics).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-navy-900/8 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-navy-900/40">{k}</p>
              <p className="break-all font-mono text-[11px] text-navy-900/75">{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Note>
            Topic names carry the mandatory team prefix. On the cluster, the input connector subscribes to{' '}
            <span className="font-mono">{stats.topics.raw}</span> and both transforms write to{' '}
            <span className="font-mono">{stats.topics.alerts}</span>, which the HTTP output connector posts back to
            this API.
          </Note>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Event log" subtitle="Recent stages, newest first" padded={false}>
          <div className="max-h-[420px] overflow-y-auto">
            <table className="table-base">
              <thead className="sticky top-0 bg-white">
                <tr>
                  <th>Stage</th>
                  <th>Type</th>
                  <th>Processor</th>
                  <th>Latency</th>
                  <th>Event</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Badge tone={e.stage === 'alert' || e.stage === 'sos' ? 'danger' : e.stage === 'dlq' ? 'warn' : e.stage === 'processed' ? 'ok' : 'info'}>
                        {e.stage}
                      </Badge>
                    </td>
                    <td className="text-xs text-navy-900/70">{e.event_type}</td>
                    <td className="font-mono text-[11px] text-navy-900/55">{e.processor}</td>
                    <td className="tabular-nums text-xs">{e.latency_ms ? `${e.latency_ms} ms` : '—'}</td>
                    <td className="font-mono text-[10px] text-navy-900/35">{String(e.event_id).slice(0, 12)}</td>
                  </tr>
                ))}
                {events.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-navy-900/45">
                      No events yet — run the demo scenario.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Live socket feed" subtitle="What the browser receives right now" padded={false}>
          <ul className="max-h-[420px] divide-y divide-navy-900/5 overflow-y-auto text-xs">
            {liveEvents.slice(0, 25).map((e, i) => (
              <li key={`${e.type}-${i}`} className="px-4 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-navy-900">{e.type}</span>
                  {e.stage && <Badge tone={e.stage === 'alert' ? 'danger' : 'info'}>{e.stage}</Badge>}
                </div>
                <p className="mt-0.5 truncate font-mono text-[10px] text-navy-900/45">
                  {e.event_type || e.alert?.title || e.data?.trip_id || ''}
                </p>
              </li>
            ))}
            {liveEvents.length === 0 && (
              <li className="px-4 py-10 text-center text-navy-900/45">Waiting for messages…</li>
            )}
          </ul>
        </Card>
      </div>

      {message && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {message}
        </p>
      )}
    </div>
  )
}
