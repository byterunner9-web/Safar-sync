import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  Fuel,
  LayoutDashboard,
  LogOut,
  Map,
  MapPinned,
  Menu,
  MessageSquare,
  Radio,
  Route,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useLive } from '../lib/live'
import { Badge, fmtTime } from './ui'

const NAV = {
  driver: [
    { to: '/driver', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/driver/route', label: 'Smart route', icon: Route },
    { to: '/driver/facilities', label: 'Nearby facilities', icon: MapPinned },
    { to: '/driver/community', label: 'Road community', icon: MessageSquare },
    { to: '/driver/trips', label: 'My trips & fuel', icon: Truck },
  ],
  fleet_owner: [
    { to: '/fleet', label: 'Fleet overview', icon: LayoutDashboard, end: true },
    { to: '/fleet/vehicles', label: 'Vehicles', icon: Truck },
    { to: '/fleet/drivers', label: 'Drivers', icon: Users },
    { to: '/fleet/trips', label: 'Trips & tracking', icon: Map },
    { to: '/fleet/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/fleet/pipeline', label: 'Pipeline', icon: Radio },
  ],
  admin: [
    { to: '/admin/pipeline', label: 'Pipeline monitor', icon: Radio },
    { to: '/admin/moderation', label: 'Moderation', icon: ShieldCheck },
  ],
}

export default function Layout() {
  const { user, logout } = useAuth()
  const { status, alerts, clearAlerts } = useLive()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [toast, setToast] = useState(null)

  useEffect(() => {
    if (!alerts.length) return
    setToast(alerts[0])
    const t = setTimeout(() => setToast(null), 7000)
    return () => clearTimeout(t)
  }, [alerts])

  const items = NAV[user?.role] || []
  const roleLabel = { driver: 'Driver', fleet_owner: 'Fleet owner', admin: 'Administrator' }[user?.role] || user?.role

  return (
    <div className="min-h-screen lg:flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] transform bg-navy-900 text-white transition-transform lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-3 px-5 py-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 font-extrabold">
              SS
            </div>
            <div>
              <p className="text-sm font-bold leading-tight tracking-wide">SAFAR SYNC</p>
              <p className="text-[10px] uppercase tracking-widest text-white/45">Every mile. In sync.</p>
            </div>
            <button className="ml-auto lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
              <X size={18} />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
            {items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive ? 'bg-brand-600 text-white' : 'text-white/65 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <Icon size={17} />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="border-t border-white/10 px-4 py-4">
            <div className="mb-3 flex items-center gap-2 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === 'live' ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className="text-white/60">
                {status === 'live' ? 'Live stream connected' : 'Reconnecting…'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-bold">
                {user?.full_name?.slice(0, 2).toUpperCase() || '??'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{user?.full_name}</p>
                <p className="text-[11px] text-white/45">{roleLabel}</p>
              </div>
              <button
                onClick={() => {
                  logout()
                  navigate('/login')
                }}
                className="rounded-lg p-2 text-white/50 hover:bg-white/10 hover:text-white"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-navy-950/40 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-navy-900/8 bg-white/85 px-4 py-3 backdrop-blur lg:px-8">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2 text-xs text-navy-900/50">
            <Activity size={14} className="text-brand-600" />
            <span className="hidden sm:inline">Real-time pipeline</span>
            <Badge tone={status === 'live' ? 'ok' : 'warn'}>{status === 'live' ? 'connected' : 'offline'}</Badge>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-navy-900/40 sm:inline">{roleLabel} workspace</span>
            <button
              className="relative rounded-lg border border-navy-900/10 p-2 text-navy-800 hover:bg-navy-900/5"
              onClick={clearAlerts}
              aria-label="Clear notifications"
              title="Clear live alerts"
            >
              <Bell size={16} />
              {alerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal-danger px-1 text-[10px] font-bold text-white">
                  {alerts.length}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {/* Live alert toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 w-[min(380px,calc(100vw-2rem))] animate-[fade_.2s_ease-out]">
          <div className="overflow-hidden rounded-2xl border border-red-200 bg-white shadow-xl">
            <div className="flex items-center gap-2 bg-red-600 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white">
              <Bell size={13} /> Live route alert · {fmtTime(new Date().toISOString())}
            </div>
            <div className="px-4 py-3">
              <p className="text-sm font-semibold text-navy-900">{toast.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-navy-900/60">{toast.message}</p>
              <div className="mt-2 flex items-center gap-2">
                <Badge tone={toast.severity}>{toast.severity}</Badge>
                {toast.category && <span className="text-[11px] text-navy-900/40">{toast.category}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
