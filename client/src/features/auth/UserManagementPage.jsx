import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'

const roles = ['Admin', 'Engineer', 'Operator', 'Viewer']

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: 'Viewer',
}

const fieldClass =
  'w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none transition focus:border-violet-400/40'

function messageFromError(error, fallback) {
  return error.response?.data?.error?.message ?? fallback
}

export function UserManagementPage() {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [updatingId, setUpdatingId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    http.get('/auth/users')
      .then((response) => {
        if (active) setUsers(response.data.data)
      })
      .catch((requestError) => {
        if (active) setError(messageFromError(requestError, 'Unable to load users.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function createUser(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const name = form.name.trim()
    const email = form.email.trim()
    if (name.length < 2 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      form.password.length < 8 || form.password.length > 128) {
      setError('Enter a name of at least 2 characters, a valid email, and a password between 8 and 128 characters.')
      return
    }

    setSubmitting(true)
    try {
      const response = await http.post('/auth/users', {
        name,
        email,
        password: form.password,
        role: form.role,
      })
      setUsers((current) => [response.data.data, ...current])
      setForm(emptyForm)
      setSuccess('User created successfully.')
    } catch (requestError) {
      setError(messageFromError(requestError, 'Unable to create user.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function updateUser(user, changes) {
    setError('')
    setSuccess('')
    setUpdatingId(user.id)
    try {
      const response = await http.patch(`/auth/users/${user.id}`, changes)
      setUsers((current) => current.map((item) =>
        item.id === user.id ? response.data.data : item,
      ))
      setSuccess(`${user.name}'s account was updated.`)
    } catch (requestError) {
      setError(messageFromError(requestError, 'Unable to update user.'))
    } finally {
      setUpdatingId('')
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <section className="border-b border-white/[0.07] pb-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">Administration</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">User management</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-400">Create accounts and manage user roles and access.</p>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-4 py-3 text-sm text-emerald-300">
          {success}
        </div>
      )}

      <section className="rounded-xl border border-white/[0.08] bg-[#151518] p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-sm font-semibold text-zinc-100">Create user</h2>
          <p className="mt-1 text-xs text-zinc-500">The password is used to sign in and is never displayed after creation.</p>
        </div>
        <form onSubmit={createUser} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <label className="text-xs font-medium text-zinc-400">
            Name
            <input
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              className={`mt-2 ${fieldClass}`}
            />
          </label>
          <label className="text-xs font-medium text-zinc-400">
            Email
            <input
              required
              type="email"
              maxLength={254}
              autoComplete="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              className={`mt-2 ${fieldClass}`}
            />
          </label>
          <label className="text-xs font-medium text-zinc-400">
            Password
            <input
              required
              type="password"
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              className={`mt-2 ${fieldClass}`}
            />
          </label>
          <label className="text-xs font-medium text-zinc-400">
            Role
            <select
              value={form.role}
              onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))}
              className={`mt-2 ${fieldClass}`}
            >
              {roles.map((role) => <option key={role} value={role}>{role}</option>)}
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-violet-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Creating…' : 'Create user'}
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
        <div className="border-b border-white/[0.07] px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-100">Accounts</h2>
          <p className="mt-1 text-xs text-zinc-500">Change roles or activate and deactivate accounts.</p>
        </div>
        {loading ? (
          <div role="status" className="space-y-3 p-5">
            {[0, 1, 2].map((row) => <div key={row} className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />)}
          </div>
        ) : users.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-zinc-300">No users found</p>
            <p className="mt-1 text-xs text-zinc-500">Create an account using the form above.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {users.map((user) => {
              const updating = updatingId === user.id
              return (
                <div key={user.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-zinc-200">{user.name}</p>
                    <p className="mt-1 break-all text-xs text-zinc-500">{user.email}</p>
                  </div>
                  <label className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                    Role
                    <select
                      aria-label={`Role for ${user.name}`}
                      value={user.role}
                      disabled={updating}
                      onChange={(event) => void updateUser(user, { role: event.target.value })}
                      className="mt-1 block rounded-lg border border-white/[0.08] bg-[#101014] px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-violet-400/40 disabled:opacity-50"
                    >
                      {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                      user.active
                        ? 'border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300'
                        : 'border-zinc-400/15 bg-zinc-400/[0.05] text-zinc-400'
                    }`}>
                      {user.active ? 'Active' : 'Inactive'}
                    </span>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void updateUser(user, { active: !user.active })}
                      className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {updating ? 'Saving…' : user.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
