import { useEffect } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAudit } from './state.tsx'
import { cx } from './cx.ts'
import Home from './pages/Home.tsx'
import Connect from './pages/Connect.tsx'
import Rules from './pages/Rules.tsx'
import Run from './pages/Run.tsx'
import Results from './pages/Results.tsx'

const STEPS = ['Connect', 'Rules', 'Run', 'Results']

function Header() {
  const { pathname } = useLocation()
  const { model, file } = useAudit()
  const step = STEPS.findIndex((s) => pathname === '/' + s.toLowerCase())
  return (
    <header className="sticky top-0 z-10 border-b border-mist/30 bg-forest">
      <div className="wrap flex h-16 items-center gap-7">
        <Link to="/" className="text-2xl font-bold tracking-tight whitespace-nowrap"> Gavel</Link>
        {step >= 0 && (
          <nav className="flex flex-1 gap-1">
            {STEPS.map((s, i) => (
              <NavLink
                key={s}
                to={'/' + s.toLowerCase()}
                className={cx('items-baseline gap-2 rounded-full px-3 py-1.5 text-[15px] font-medium', i === step ? 'flex bg-black/15' : 'hidden text-mist sm:flex')}
              >
                <i className="hidden text-xs not-italic opacity-70 sm:inline">0{i + 1}</i>
                {i < step && '✓ '}{s}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="ml-auto hidden gap-2 text-sm text-mist md:flex">
          {[model, file].filter(Boolean).map((t) => (
            <span key={t} className="rounded-full border border-mist/30 px-2.5 py-0.5">{t}</span>
          ))}
        </div>
      </div>
      {step >= 0 && (
        <div className="h-0.5 bg-mist/30">
          <div className="h-full bg-paper transition-[width]" style={{ width: `${(step + 1) * 25}%` }} />
        </div>
      )}
    </header>
  )
}

const Require = ({ ok, to }: { ok: boolean; to: string }) => (ok ? <Outlet /> : <Navigate to={to} replace />)

export default function App() {
  const { model, rules, startedAt } = useAudit()
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <>
      <Header />
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/connect" element={<Connect />} />
          <Route element={<Require ok={!!model} to="/connect" />}>
            <Route path="/rules" element={<Rules />} />
            <Route element={<Require ok={rules.some((r) => r.on)} to="/rules" />}>
              <Route path="/run" element={<Run />} />
            </Route>
            <Route element={<Require ok={!!startedAt} to="/rules" />}>
              <Route path="/results" element={<Results />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
