import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react'
import { Badge, Card, ErrorBox, Loading, Note, Stat, fmtTime } from '../components/ui'
import { api } from '../lib/api'

export default function Moderation() {
  const [reports, setReports] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    try {
      setReports(await api.get('/api/road-reports'))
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

  async function setStatus(id, status) {
    setBusy(id)
    try {
      await api.post(`/api/road-reports/${id}/status`, { status })
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <Loading label="Loading reports" />
  if (error) return <ErrorBox error={error} onRetry={load} />

  const confirmed = reports.filter((r) => r.verified).length
  const active = reports.filter((r) => r.status === 'active').length

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-navy-900">Moderation</h1>
        <p className="mt-1 text-sm text-navy-900/55">
          Community road reports. Corroboration is computed by the stream before it reaches this queue.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total reports" value={reports.length} icon={ShieldCheck} />
        <Stat label="Auto-confirmed" value={confirmed} hint="3+ reports in 15 min" tone="ok" />
        <Stat label="Open" value={active} tone={active ? 'warn' : 'ok'} />
      </div>

      <Card title="Report queue" padded={false}>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Category</th>
                <th>Detail</th>
                <th>Corroboration</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td className="capitalize font-medium">{r.category.replace('_', ' ')}</td>
                  <td>
                    <p className="text-xs text-navy-900/70">{r.description || '—'}</p>
                    <p className="mt-0.5 text-[11px] text-navy-900/35">
                      {r.corridor || 'no corridor'} · {fmtTime(r.created_at)}
                    </p>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-sm font-semibold">{r.confirmations}</span>
                      {r.verified ? <Badge tone="ok">confirmed</Badge> : <Badge tone="low">single</Badge>}
                    </div>
                  </td>
                  <td>
                    <Badge tone={r.status === 'active' ? 'info' : r.status === 'resolved' ? 'ok' : 'danger'}>
                      {r.status}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex gap-1.5">
                      <button
                        className="btn-ghost !px-2.5 !py-1 !text-[11px]"
                        disabled={busy === r.id || r.status === 'resolved'}
                        onClick={() => setStatus(r.id, 'resolved')}
                        title="Mark resolved"
                      >
                        <CheckCircle2 size={12} /> Resolve
                      </button>
                      <button
                        className="btn-ghost !px-2.5 !py-1 !text-[11px]"
                        disabled={busy === r.id || r.status === 'rejected'}
                        onClick={() => setStatus(r.id, 'rejected')}
                        title="Reject"
                      >
                        <XCircle size={12} /> Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {reports.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-navy-900/45">
                    Nothing to moderate.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Note>
        Rejecting a report here does not retract alerts already delivered — those are historical events. Stopping a
        report from generating new alerts happens by resolving it, after which the transform no longer matches it.
      </Note>
    </div>
  )
}
