import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { http } from '../api/http.js'
import { useAuth } from '../features/auth/useAuth.js'

const navigation = [
  {
    label: 'Overview',
    to: '/',
    icon: <path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />,
  },
  {
    label: 'Projects',
    to: '/projects',
    icon: <path d="M3.75 6.75h6l1.5 1.5h9v10.5H3.75zM3.75 6.75V4.5h6l1.5 1.5" />,
  },
  {
    label: 'Deployments',
    to: '/deployments',
    icon: <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" />,
  },
  {
    label: 'Infrastructure',
    to: '/infrastructure',
    icon: <path d="M4 19V9m8 10V5m8 14v-7M2 19h20M2 9h4m4-4h4m4 7h4" />,
  },
  {
    label: 'Incidents',
    to: '/incidents',
    icon: <path d="M12 3 2.8 19h18.4L12 3Zm0 5.5v5m0 2.5v.1" />,
  },
  {
    label: 'User management',
    to: '/users',
    adminOnly: true,
    icon: <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm2 5h4m-2-2v4" />,
  },
]

function Brand() {
  return (
    <Link aria-label="NexOps home" className="flex items-center gap-3" to="/">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500 text-base font-bold text-white shadow-lg shadow-violet-950/30">
        N
      </span>
      <span>
        <span className="block text-[15px] font-semibold tracking-tight text-zinc-100">
          NexOps
        </span>
        <span className="block text-[11px] text-zinc-500">
          Engineering operations
        </span>
      </span>
    </Link>
  )
}

function Navigation({ onNavigate, user }) {
  return (
    <nav aria-label="Main navigation" className="space-y-1">
      <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-600">
        Workspace
      </p>
      {navigation
        .filter((item) => !item.adminOnly || user?.role === 'Admin')
        .map((item) => (
        <NavLink
          key={item.to}
          end={item.to === '/'}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group flex items-center gap-3 rounded-lg border px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 ${
              isActive
                ? 'border-violet-400/15 bg-violet-500/10 text-violet-200'
                : 'border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
            }`
          }
        >
          <svg
            aria-hidden="true"
            className="h-[17px] w-[17px] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.6"
            viewBox="0 0 24 24"
          >
            {item.icon}
          </svg>
          {item.label}
        </NavLink>
        ))}
    </nav>
  )
}

export function AppShell() {
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [connection, setConnection] = useState('checking')
  const initials = user?.name
    ?.split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  useEffect(() => {
    let active = true
    let timer

    async function checkConnection() {
      try {
        const { data } = await http.get('/health')
        if (active) {
          setConnection(
            data.data.status === 'ok'
              ? 'online'
              : data.data.database === 'disconnected'
                ? 'database-disconnected'
                : 'offline',
          )
        }
      } catch (error) {
        if (active) {
          setConnection(
            error.response?.data?.data?.database === 'disconnected'
              ? 'database-disconnected'
              : 'offline',
          )
        }
      } finally {
        if (active) timer = window.setTimeout(checkConnection, 30000)
      }
    }

    checkConnection()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [])

  const connectionLabel =
    connection === 'online'
      ? 'Workspace online'
      : connection === 'database-disconnected'
        ? 'Database disconnected'
        : connection === 'checking'
          ? 'Checking connection'
          : 'Workspace offline'
  const connectionColor =
    connection === 'online'
      ? 'bg-emerald-400'
      : connection === 'database-disconnected'
        ? 'bg-amber-400'
        : 'bg-red-400'

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 lg:flex">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-white/[0.07] bg-[#101014] px-4 py-5 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-10 flex items-center justify-between px-2">
          <Brand />
          <button
            type="button"
            aria-label="Close navigation"
            className="rounded-md p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <Navigation onNavigate={() => setMobileOpen(false)} user={user} />

        <div className="mt-auto border-t border-white/[0.07] px-2 pt-4">
          <div className="rounded-lg border border-white/[0.06] bg-[#18181B]/70 px-3 py-3">
            <div className="flex items-center gap-2">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connection === 'checking' ? 'bg-zinc-500' : connectionColor
                }`}
              />
              <span className="text-xs font-medium text-zinc-300">
                {connectionLabel}
              </span>
            </div>
          </div>
          <p className="mt-4 px-1 text-[10px] text-zinc-700">NEXOPS · ENGINEERING OPS</p>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/[0.07] bg-[#09090B]/90 px-4 backdrop-blur-xl sm:px-7">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              className="rounded-lg border border-white/[0.08] p-2 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="text-xs font-medium text-zinc-500 sm:text-sm">
              Engineering operations
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              aria-label="Open profile menu"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((open) => !open)}
              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.05]"
            >
              <span className="hidden text-right sm:block">
                <span className="block text-xs font-medium text-zinc-200">{user?.name}</span>
                <span className="mt-0.5 block text-[10px] text-zinc-500">{user?.role}</span>
              </span>
              <span className="grid h-8 w-8 place-items-center rounded-full border border-violet-400/20 bg-violet-500/10 text-[11px] font-semibold text-violet-200">
                {initials}
              </span>
              <svg aria-hidden="true" className="hidden h-3.5 w-3.5 text-zinc-600 sm:block" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path d="m7 10 5 5 5-5" />
              </svg>
            </button>
            {profileOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close profile menu"
                  className="fixed inset-0 z-20 cursor-default"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="absolute right-0 top-12 z-30 w-56 rounded-xl border border-white/10 bg-[#18181B] p-2 shadow-2xl shadow-black/50">
                  <div className="border-b border-white/[0.07] px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-zinc-100">{user?.name}</p>
                    <p className="mt-1 truncate text-xs text-zinc-500">{user?.email}</p>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wider text-violet-300">{user?.role}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false)
                      logout()
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-zinc-300 transition hover:bg-red-400/10 hover:text-red-300"
                  >
                    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7">
                      <path d="M10 17l5-5-5-5m5 5H3m9-9h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
                    </svg>
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-7 sm:px-7 lg:px-9 lg:py-9">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
