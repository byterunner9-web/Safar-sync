import { AlertTriangle, Info, Loader2, TriangleAlert } from 'lucide-react'

export function Card({ title, subtitle, action, children, className = '', padded = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 border-b border-navy-900/8 px-5 py-4">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-navy-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-navy-900/50">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, hint, tone = 'default', icon: Icon }) {
  const tones = {
    default: 'text-navy-900',
    ok: 'text-signal-ok',
    warn: 'text-signal-warn',
    danger: 'text-signal-danger',
    info: 'text-signal-info',
  }
  return (
    <div className="card px-5 py-4">
      <div className="flex items-start justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-navy-900/45">{label}</p>
        {Icon && <Icon size={16} className="text-navy-900/30" />}
      </div>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${tones[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-navy-900/45">{hint}</p>}
    </div>
  )
}

const severityStyles = {
  low: 'bg-slate-100 text-slate-600 ring-slate-200',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  high: 'bg-orange-50 text-orange-700 ring-orange-200',
  critical: 'bg-red-50 text-red-700 ring-red-200',
  info: 'bg-brand-50 text-brand-700 ring-brand-200',
}

export function Badge({ children, tone = 'info', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
        severityStyles[tone] || severityStyles.info
      } ${className}`}
    >
      {children}
    </span>
  )
}

export function StatusPill({ status }) {
  const map = {
    active: ['Active', 'info'],
    planned: ['Planned', 'low'],
    delayed: ['Delayed', 'warn'],
    completed: ['Completed', 'ok'],
    available: ['Available', 'ok'],
    on_trip: ['On trip', 'info'],
    maintenance: ['Maintenance', 'warn'],
    valid: ['Valid', 'ok'],
    expiring: ['Expiring', 'warn'],
    expired: ['Expired', 'danger'],
  }
  const [label, tone] = map[status] || [status, 'low']
  return <Badge tone={tone}>{label}</Badge>
}

export function Loading({ label = 'Loading' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-navy-900/50">
      <Loader2 size={16} className="animate-spin" />
      {label}…
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">Something went wrong</p>
        <p className="mt-0.5 text-red-700/80">{String(error?.message || error)}</p>
      </div>
      {onRetry && (
        <button className="btn-ghost !py-1.5 !text-xs" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function Empty({ children = 'Nothing here yet.' }) {
  return <div className="py-10 text-center text-sm text-navy-900/45">{children}</div>
}

export function Simulated({ children = 'Simulated data' }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 ring-1 ring-inset ring-amber-200">
      <TriangleAlert size={11} />
      {children}
    </span>
  )
}

export function Note({ children }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-navy-900/[0.035] px-3 py-2 text-xs leading-relaxed text-navy-900/60">
      <Info size={13} className="mt-0.5 shrink-0 text-brand-600" />
      <span>{children}</span>
    </p>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-navy-900/45">{hint}</span>}
    </label>
  )
}

export const fmtMoney = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

export const fmtTime = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
