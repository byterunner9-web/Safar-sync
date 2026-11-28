import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Gauge, Radio, ShieldCheck, Truck } from 'lucide-react'
import { useAuth } from '../lib/auth'

const HOME = { driver: '/driver', fleet_owner: '/fleet', admin: '/admin/pipeline' }

const DEMO = [
  { role: 'Driver', email: 'ravi@safarsync.in', name: 'Ravi Kumar', icon: Truck },
  { role: 'Fleet owner', email: 'owner@safarsync.in', name: 'Meera Rao', icon: Gauge },
  { role: 'Administrator', email: 'admin@safarsync.in', name: 'Platform admin', icon: ShieldCheck },
]
const PASSWORD = 'SafarDemo123'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('ravi@safarsync.in')
  const [password, setPassword] = useState(PASSWORD)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e?.preventDefault()
    setBusy(true)
    setError('')
    try {
      const user = await login(email.trim(), password)
      navigate(HOME[user.role] || '/driver', { replace: true })
    } catch (err) {
      setError(err.message || 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  function useDemo(demoEmail) {
    setEmail(demoEmail)
    setPassword(PASSWORD)
    setTimeout(() => {
      setBusy(true)
      login(demoEmail, PASSWORD)
        .then((u) => navigate(HOME[u.role] || '/driver', { replace: true }))
        .catch((err) => setError(err.message))
        .finally(() => setBusy(false))
    }, 0)
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-900 p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-500/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 font-extrabold">SS</div>
          <div>
            <p className="text-sm font-bold tracking-wide">SAFAR SYNC</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/45">Truck mobility, in sync</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-4xl font-extrabold leading-[1.15]">
            Every mile.
            <br />
            Every need.
            <br />
            <span className="text-brand-300">In sync.</span>
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-white/65">
            One platform connecting drivers, fleet owners, vehicles, warehouses and roadside help — with a
            real-time Condense stream pipeline routing road conditions only to the trucks they actually affect.
          </p>

          <div className="mt-8 space-y-3">
            {[
              { icon: Radio, title: 'Stream-routed alerts', text: 'Corridor matching + 15-min corroboration window' },
              { icon: Truck, title: 'Driver-first tools', text: 'Route, facilities, fuel and breakdown support' },
              { icon: Gauge, title: 'Fleet visibility', text: 'Vehicles, documents, expenses and live ETAs' },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex items-start gap-3 rounded-xl bg-white/[0.06] p-3">
                <Icon size={17} className="mt-0.5 text-brand-300" />
                <div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs text-white/50">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-[11px] text-white/35">
          Configure 2026 · Condense × Bosch Mobility · all telemetry on this build is synthetic demo data
        </p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 font-extrabold text-white">
              SS
            </div>
            <p className="text-lg font-extrabold text-navy-900">SAFAR SYNC</p>
          </div>

          <h2 className="text-2xl font-bold text-navy-900">Sign in</h2>
          <p className="mt-1 text-sm text-navy-900/50">Use a demo account below or your own credentials.</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="label">Email</span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="label">Password</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>
            )}

            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>

          <div className="mt-8">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-900/40">
              Demo accounts
            </p>
            <div className="space-y-2">
              {DEMO.map(({ role, email: demoEmail, name, icon: Icon }) => (
                <button
                  key={demoEmail}
                  onClick={() => useDemo(demoEmail)}
                  disabled={busy}
                  className="flex w-full items-center gap-3 rounded-xl border border-navy-900/10 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/50"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-navy-900">{name}</span>
                    <span className="block truncate text-[11px] text-navy-900/45">
                      {role} · {demoEmail}
                    </span>
                  </span>
                  <ArrowRight size={14} className="text-navy-900/25" />
                </button>
              ))}
            </div>
            <p className="mt-4 text-[11px] leading-relaxed text-navy-900/40">
              Shared demo password: <span className="font-mono font-semibold">{PASSWORD}</span>. All GPS, fuel and
              facility data is simulated.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
