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

  useEffect(() => {
    let mounted = true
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
    try {
      const payload = buildDeploymentPayload(form)
      const response = await http.post('/deployments', payload)
      setDeployments((current) => [response.data.data, ...current])
      setForm(emptyForm)
      setRepositories([])
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to record deployment.')
    }
  }

  async function updateStatus(deployment, status) {
    try {
      const response = await http.patch(`/deployments/${deployment._id}`, { status })
      setDeployments((current) =>
        current.map((item) => (item._id === deployment._id ? response.data.data : item)),
      )
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to update deployment.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-indigo-600">Release operations</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Deployments</h1>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {canManage && (
        <form onSubmit={createDeployment} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2 lg:grid-cols-5">
          <select required aria-label="Project" value={form.projectId} onChange={(event) => loadRepositories(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select project</option>
            {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
          </select>
          <select aria-label="Repository" value={form.repositoryId ?? ''} onChange={(event) => setForm((current) => ({ ...current, repositoryId: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">No repository</option>
            {repositories.map((repository) => <option key={repository._id} value={repository._id}>{repository.name}</option>)}
          </select>
          <select aria-label="Environment" value={form.environment} onChange={(event) => setForm((current) => ({ ...current, environment: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option>Development</option><option>Staging</option><option>Production</option>
          </select>
          <input required aria-label="Version" placeholder="Version or commit" value={form.version} onChange={(event) => setForm((current) => ({ ...current, version: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Record deployment</button>
        </form>
      )}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {deployments.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No deployments recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {deployments.map((deployment) => (
              <article key={deployment._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{deployment.project?.name} · {deployment.version}</p>
                  <p className="mt-1 text-xs text-slate-500">{deployment.environment} · {deployment.repository?.name || 'No repository'} · {new Date(deployment.deployedAt).toLocaleString()}</p>
                </div>
                {canManage ? (
                  <select aria-label={`Status for ${deployment.version}`} value={deployment.status} onChange={(event) => updateStatus(deployment, event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium">
                    <option>Pending</option><option>In progress</option><option>Succeeded</option><option>Failed</option><option>Rolled back</option>
                  </select>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{deployment.status}</span>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
