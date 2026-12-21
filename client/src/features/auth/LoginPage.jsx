import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './useAuth.js'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (user) {
    return <Navigate to="/" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(email, password)
      navigate(location.state?.from?.pathname ?? '/', { replace: true })
    } catch (requestError) {
      setError(
        requestError.response?.data?.error?.message ??
          'Unable to sign in. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#09090B] px-5">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-500/[0.06] blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(#ffffff08_1px,transparent_1px)] [background-size:24px_24px] opacity-30" />
      </div>
      <form
        className="relative w-full max-w-md rounded-2xl border border-white/[0.09] bg-[#101014]/95 p-7 shadow-2xl shadow-black/40 backdrop-blur"
        onSubmit={handleSubmit}
      >
        <div className="mb-7 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500 text-lg font-bold text-white">
            N
          </span>
          <span>
            <span className="block text-sm font-semibold text-zinc-100">NexOps</span>
            <span className="block text-xs text-zinc-500">Engineering operations</span>
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">Welcome back</h1>
        <p className="mt-2 text-sm text-zinc-500">
          Use an account provisioned by a NexOps administrator.
        </p>

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/[0.08] px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <label className="mt-6 block text-sm font-medium text-zinc-300">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full rounded-lg border border-white/10 bg-[#18181B] px-3 py-2.5 text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/10"
          />
        </label>

        <label className="mt-4 block text-sm font-medium text-zinc-300">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border border-white/10 bg-[#18181B] px-3 py-2.5 text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/10"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="mt-6 w-full rounded-lg bg-violet-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
