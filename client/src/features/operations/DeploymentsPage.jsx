import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'
import { useAuth } from '../auth/useAuth.js'
import { buildDeploymentPayload } from './deploymentPayload.js'

const emptyForm = {
  projectId: '',
  environment: 'Development',
  version: '',
  status: 'Pending',
  notes: '',
}

export function DeploymentsPage() {
  const { user } = useAuth()
  const canManage = ['Admin', 'Engineer', 'Operator'].includes(user?.role)
  const [projects, setProjects] = useState([])
  const [repositories, setRepositories] = useState([])
  const [deployments, setDeployments] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [environmentFilter, setEnvironmentFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    Promise.all([http.get('/projects'), http.get('/deployments')])
      .then(([projectResponse, deploymentResponse]) => {
        if (mounted) {
          setProjects(projectResponse.data.data)
          setDeployments(deploymentResponse.data.data)
        }
      })
      .catch((requestError) => {
        if (mounted) {
          setError(requestError.response?.data?.error?.message ?? 'Unable to load deployments.')
        }
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  async function loadRepositories(projectId) {
    setForm((current) => {
      const next = { ...current, projectId }
      delete next.repositoryId
      return next
    })
    setRepositories([])
    if (!projectId) return
    const response = await http.get(`/projects/${projectId}/repositories`)
    setRepositories(response.data.data)
  }

  async function createDeployment(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const payload = buildDeploymentPayload(form)
      const response = await http.post('/deployments', payload)
      setDeployments((current) => [response.data.data, ...current])
      setForm(emptyForm)
      setRepositories([])
      setFormOpen(false)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to record deployment.')
    } finally {
      setSubmitting(false)
    }
  }

  async function updateStatus(deployment, status) {
    try {
      setError('')
      const response = await http.patch(`/deployments/${deployment._id}`, { status })
      setDeployments((current) =>
        current.map((item) => (item._id === deployment._id ? response.data.data : item)),
      )
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to update deployment.')
    }
  }

  const filteredDeployments = deployments.filter((deployment) => {
    const matchesEnvironment =
      environmentFilter === 'All' || deployment.environment === environmentFilter
    const matchesStatus = statusFilter === 'All' || deployment.status === statusFilter
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      deployment.project?.name?.toLowerCase().includes(query) ||
      deployment.repository?.name?.toLowerCase().includes(query) ||
      deployment.version?.toLowerCase().includes(query)
    return matchesEnvironment && matchesStatus && matchesSearch
  })

  function statusStyle(status) {
    if (status === 'Succeeded') return 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
    if (status === 'Failed') return 'border-red-400/20 bg-red-400/[0.07] text-red-300'
    if (status === 'Rolled back') return 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
    if (status === 'In progress') return 'border-blue-400/20 bg-blue-400/[0.07] text-blue-300'
    return 'border-zinc-400/20 bg-zinc-400/[0.07] text-zinc-300'
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">Release operations</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">Deployments</h1>
          <p className="mt-2 text-sm text-zinc-400">Track releases and deployment status across environments.</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setFormOpen(true)} className="inline-flex h-10 items-center justify-center rounded-lg bg-violet-500 px-4 text-sm font-medium text-white shadow-lg shadow-violet-950/20 transition hover:bg-violet-400">
            Record deployment
          </button>
        )}
      </div>
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="ml-4 text-xs text-red-200/70 hover:text-red-100">Dismiss</button>
        </div>
      )}
      {formOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-8" role="dialog" aria-modal="true" aria-labelledby="deployment-form-title">
          <button type="button" aria-label="Close deployment form" className="absolute inset-0 cursor-default" onClick={() => setFormOpen(false)} />
          <form onSubmit={createDeployment} className="relative z-10 w-full max-w-2xl rounded-xl border border-white/[0.08] bg-[#18181B] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="deployment-form-title" className="text-lg font-semibold text-zinc-100">Record deployment</h2><p className="mt-1 text-xs text-zinc-500">Add a deployment to the release history.</p></div>
              <button type="button" aria-label="Close" onClick={() => setFormOpen(false)} className="rounded-lg border border-white/[0.08] p-2 text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200">×</button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-zinc-400">Project
                <select required aria-label="Project" value={form.projectId} onChange={(event) => loadRepositories(event.target.value)} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option value="">Select project</option>
                  {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-zinc-400">Repository
                <select aria-label="Repository" value={form.repositoryId ?? ''} onChange={(event) => setForm((current) => ({ ...current, repositoryId: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option value="">No repository</option>
                  {repositories.map((repository) => <option key={repository._id} value={repository._id}>{repository.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-zinc-400">Environment
                <select aria-label="Environment" value={form.environment} onChange={(event) => setForm((current) => ({ ...current, environment: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option>Development</option><option>Staging</option><option>Production</option>
                </select>
              </label>
              <label className="text-xs font-medium text-zinc-400">Version
                <input required aria-label="Version" placeholder="Version or commit" value={form.version} onChange={(event) => setForm((current) => ({ ...current, version: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
              </label>
              <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Status
                <select aria-label="Deployment status" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option>Pending</option><option>In progress</option><option>Succeeded</option><option>Failed</option><option>Rolled back</option>
                </select>
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-white/[0.08] px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]">Cancel</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Recording...' : 'Record deployment'}</button>
            </div>
          </form>
        </div>
      )}
      <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
        <div className="flex flex-col gap-3 border-b border-white/[0.07] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Deployment history</h2>
            <p className="mt-1 text-xs text-zinc-500">{filteredDeployments.length} of {deployments.length} releases</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Search deployments" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search releases" className="h-9 min-w-40 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
            <select aria-label="Filter environment" value={environmentFilter} onChange={(event) => setEnvironmentFilter(event.target.value)} className="h-9 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-300 outline-none">
              <option>All</option><option>Development</option><option>Staging</option><option>Production</option>
            </select>
            <select aria-label="Filter status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-9 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-300 outline-none">
              <option>All</option><option>Pending</option><option>In progress</option><option>Succeeded</option><option>Failed</option><option>Rolled back</option>
            </select>
          </div>
        </div>
        {loading ? (
          <div role="status" className="space-y-3 p-5">{[0, 1, 2].map((row) => <div key={row} className="h-16 animate-pulse rounded-lg bg-white/[0.04]" />)}</div>
        ) : filteredDeployments.length === 0 ? (
          <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-zinc-300">No deployments found</p><p className="mt-1 text-xs text-zinc-500">Adjust the filters or record a new deployment.</p></div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredDeployments.map((deployment) => (
              <article key={deployment._id} className="grid gap-3 px-5 py-4 transition-colors hover:bg-white/[0.025] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-zinc-200">{deployment.project?.name || 'Unknown project'} <span className="font-normal text-zinc-500">· {deployment.version}</span></p>
                  <p className="mt-1 break-words text-xs text-zinc-500">{deployment.environment} · {deployment.repository?.name || 'No repository'} · {deployment.deployedAt ? new Date(deployment.deployedAt).toLocaleString() : 'Time unavailable'}</p>
                </div>
                {canManage ? (
                  <select aria-label={`Status for ${deployment.version}`} value={deployment.status} onChange={(event) => updateStatus(deployment, event.target.value)} className={`h-9 min-w-32 rounded-full border px-3 text-xs font-medium outline-none ${statusStyle(deployment.status)}`}>
                    <option>Pending</option><option>In progress</option><option>Succeeded</option><option>Failed</option><option>Rolled back</option>
                  </select>
                ) : (
                  <span className={`justify-self-start rounded-full border px-3 py-1 text-xs font-medium sm:justify-self-end ${statusStyle(deployment.status)}`}>{deployment.status}</span>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
