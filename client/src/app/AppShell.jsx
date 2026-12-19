import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth.js'

const navigation = [
  { label: 'Overview', to: '/' },
  { label: 'Projects', to: '/projects' },
  { label: 'Deployments', to: '/deployments' },
  { label: 'Infrastructure', to: '/infrastructure' },
  { label: 'Incidents', to: '/incidents' },
]

export function AppShell() {
  const { user, logout } = useAuth()

  return (
    <div className="min-h-screen lg:flex">
      <aside className="flex w-full flex-col border-b border-slate-200 bg-white px-5 py-5 lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
        <Link aria-label="NexOps home" className="flex items-center gap-3" to="/">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
            N
          </span>
          <span>
            <span className="block text-lg font-semibold tracking-tight text-slate-900">
              NexOps
            </span>
            <span className="block text-xs text-slate-500">
              Engineering operations
            </span>
          </span>
        </Link>

        <p className="mb-2 mt-8 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="flex gap-2 overflow-x-auto lg:flex-col">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              end={item.to === '/'}
              to={item.to}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto hidden rounded-xl border border-slate-200 bg-slate-50 p-4 lg:block">
          <p className="text-sm font-semibold text-slate-800">Demo workspace</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Dashboard metrics are sample data until operational workflows are
            connected.
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
          <p className="text-sm font-medium text-slate-500">
            Engineering operations
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-500 sm:inline">
              {user?.name} · {user?.role}
            </span>
            <span
              aria-label={`${user?.name} profile`}
              className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700"
            >
              {user?.name?.slice(0, 2).toUpperCase()}
            </span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
