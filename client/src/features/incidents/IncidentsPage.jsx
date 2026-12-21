import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'
import { useAuth } from '../auth/useAuth.js'
import { resolutionButtonLabel } from './resolutionState.js'

const emptyForm = {
  projectId: '',
  serviceId: '',
  title: '',
  description: '',
  severity: 'SEV3',
  assigneeId: '',
}

export function IncidentsPage() {
  const { user } = useAuth()
  const canManage = ['Admin', 'Engineer', 'Operator'].includes(user?.role)
  const canCreate = Boolean(user)
  const [projects, setProjects] = useState([])
  const [services, setServices] = useState([])
  const [users, setUsers] = useState([])
  const [incidents, setIncidents] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [resolutionDrafts, setResolutionDrafts] = useState({})
  const [savingResolution, setSavingResolution] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    const requests = [http.get('/projects'), http.get('/incidents'), http.get('/services')]
    if (user?.role === 'Admin') requests.push(http.get('/auth/users'))

    Promise.all(requests)
      .then((responses) => {
        if (!mounted) return
        setProjects(responses[0].data.data)
        setIncidents(responses[1].data.data)
        setServices(responses[2].data.data)
        if (responses[3]) setUsers(responses[3].data.data)
      })
      .catch((requestError) => {
        if (mounted) {
          const message = requestError.response?.data?.error?.message ?? 'Unable to load incidents.'
          setError(message)
          setLoadError(message)
        }
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [user?.role])

  async function createIncident(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setSubmitting(true)
    try {
      const payload = {
        projectId: form.projectId,
        title: form.title,
        description: form.description,
        severity: form.severity,
      }
      if (form.serviceId) payload.serviceId = form.serviceId
      if (form.assigneeId) payload.assigneeId = form.assigneeId
      const response = await http.post('/incidents', payload)
      setIncidents((current) => [response.data.data, ...current])
      setForm(emptyForm)
      setFormOpen(false)
      setSuccess('Incident created successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to create incident.')
    } finally {
      setSubmitting(false)
    }
  }

  async function updateIncident(incident, changes) {
    setError('')
    setSuccess('')
    try {
      const response = await http.patch(`/incidents/${incident._id}`, changes)
      setIncidents((current) =>
        current.map((item) => (item._id === incident._id ? response.data.data : item)),
      )
      return response.data.data
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to update incident.')
      return null
    }
  }

  async function saveResolution(incident) {
    setError('')
    setSuccess('')
    setSavingResolution(incident._id)
    try {
      const response = await http.patch(`/incidents/${incident._id}`, {
        status: 'Resolved',
        resolution: resolutionDrafts[incident._id] ?? incident.resolution ?? '',
      })
      setIncidents((current) =>
        current.map((item) => (item._id === incident._id ? response.data.data : item)),
      )
      setResolutionDrafts((current) => ({
        ...current,
        [incident._id]: response.data.data.resolution,
      }))
      setSuccess('Resolution notes saved successfully.')
    } catch (requestError) {
      setError(
        requestError.response?.data?.error?.message ??
          'Unable to save resolution notes. Please try again.',
      )
    } finally {
      setSavingResolution('')
    }
  }

  const filteredServices = form.projectId
    ? services.filter((service) => service.project?._id === form.projectId)
    : services

  function severityStyle(severity) {
    if (severity === 'SEV1') return 'border-red-400/25 bg-red-400/[0.08] text-red-300'
    if (severity === 'SEV2') return 'border-orange-400/25 bg-orange-400/[0.08] text-orange-300'
    if (severity === 'SEV3') return 'border-amber-400/20 bg-amber-400/[0.06] text-amber-300'
    return 'border-blue-400/20 bg-blue-400/[0.06] text-blue-300'
  }

  function statusStyle(status) {
    if (status === 'Resolved') return 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
    if (status === 'Mitigated') return 'border-blue-400/20 bg-blue-400/[0.07] text-blue-300'
    if (status === 'Investigating') return 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
    return 'border-red-400/20 bg-red-400/[0.07] text-red-300'
  }

  const fieldClass =
    'w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none transition focus:border-violet-400/40'

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">Incident response</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">Incidents</h1>
          <p className="mt-2 text-sm text-zinc-400">Track severity, ownership, lifecycle status, and resolution.</p>
        </div>
        {canCreate && (
          <button type="button" onClick={() => setFormOpen(true)} className="inline-flex h-10 items-center justify-center rounded-lg bg-violet-500 px-4 text-sm font-medium text-white shadow-lg shadow-violet-950/20 transition hover:bg-violet-400">
            Create incident
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="ml-4 text-xs text-red-200/70 hover:text-red-100">Dismiss</button>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-4 py-3 text-sm text-emerald-300">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess('')} className="ml-4 text-xs text-emerald-200/70 hover:text-emerald-100">Dismiss</button>
        </div>
      )}

      {formOpen && canCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-8" role="dialog" aria-modal="true" aria-labelledby="incident-form-title">
          <button type="button" aria-label="Close incident form" className="absolute inset-0 cursor-default" onClick={() => setFormOpen(false)} />
        <form
          onSubmit={createIncident}
          className="relative z-10 max-h-full w-full max-w-2xl overflow-y-auto rounded-xl border border-white/[0.08] bg-[#18181B] p-5 shadow-2xl sm:p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div><h2 id="incident-form-title" className="text-lg font-semibold text-zinc-100">Create incident</h2><p className="mt-1 text-xs text-zinc-500">Capture impact, severity and affected service.</p></div>
            <button type="button" aria-label="Close" onClick={() => setFormOpen(false)} className="rounded-lg border border-white/[0.08] p-2 text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200">×</button>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-zinc-400">Project
              <select required aria-label="Project" value={form.projectId} onChange={(event) => setForm((current) => ({ ...current, projectId: event.target.value, serviceId: '' }))} className={`mt-2 ${fieldClass}`}>
                <option value="">Select project</option>
                {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-zinc-400">Affected service
              <select aria-label="Affected service" value={form.serviceId} onChange={(event) => setForm((current) => ({ ...current, serviceId: event.target.value }))} className={`mt-2 ${fieldClass}`}>
                <option value="">No affected service</option>
                {filteredServices.map((service) => <option key={service._id} value={service._id}>{service.name} · {service.environment}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Incident title
              <input required aria-label="Incident title" placeholder="Describe the incident briefly" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className={`mt-2 ${fieldClass}`} />
            </label>
            <label className="text-xs font-medium text-zinc-400">Severity
              <select aria-label="Severity" value={form.severity} onChange={(event) => setForm((current) => ({ ...current, severity: event.target.value }))} className={`mt-2 ${fieldClass}`}>
                <option>SEV1</option><option>SEV2</option><option>SEV3</option><option>SEV4</option>
              </select>
            </label>
            {user?.role === 'Admin' && (
              <label className="text-xs font-medium text-zinc-400">Assignee
                <select aria-label="Assignee" value={form.assigneeId} onChange={(event) => setForm((current) => ({ ...current, assigneeId: event.target.value }))} className={`mt-2 ${fieldClass}`}>
                  <option value="">Unassigned</option>
                  {users.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.role}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Description
              <textarea required aria-label="Description" placeholder="Describe impact and current observations" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className={`mt-2 min-h-28 ${fieldClass}`} />
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-white/[0.08] px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Creating...' : 'Create incident'}</button>
          </div>
        </form>
        </div>
      )}

      <section className="space-y-3">
        {loading ? (
          <div aria-label="Loading incidents" role="status" className="space-y-3">
            {[0, 1, 2].map((row) => <div key={row} className="h-36 animate-pulse rounded-xl border border-white/[0.07] bg-[#17171B]" />)}
          </div>
        ) : incidents.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#151518] px-5 py-12 text-center">
            <p className="text-sm font-medium text-zinc-300">{loadError ? 'Incident list unavailable' : 'No incidents recorded'}</p>
            <p className="mt-1 text-xs text-zinc-500">{loadError ? 'Try refreshing the page after the service is available.' : 'Incidents will appear here when created.'}</p>
          </div>
        ) : (
          incidents.map((incident) => (
            <article key={incident._id} className={`rounded-xl border bg-[#151518] p-5 transition-colors hover:border-white/[0.12] ${incident.severity === 'SEV1' && incident.status !== 'Resolved' ? 'border-red-400/20' : 'border-white/[0.08]'}`}>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-md border px-2 py-1 text-[10px] font-semibold tracking-wide ${severityStyle(incident.severity)}`}>{incident.severity}</span>
                    <span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${statusStyle(incident.status)}`}>{incident.status}</span>
                  </div>
                  <h2 className="mt-3 break-words text-base font-semibold text-zinc-100">{incident.title}</h2>
                  <p className="mt-1 break-words text-xs text-zinc-500">
                    {incident.project?.name || 'Unknown project'}
                    {incident.service ? ` · ${incident.service.name}` : ''}
                    {' · '}Opened {incident.openedAt ? new Date(incident.openedAt).toLocaleString() : 'time unavailable'}
                  </p>
                </div>
                <p className="shrink-0 rounded-lg border border-white/[0.06] bg-[#101014] px-3 py-2 text-xs text-zinc-400">
                  Assigned to <span className="font-medium text-zinc-200">{incident.assignee?.name || 'Unassigned'}</span>
                </p>
              </div>
              <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-300">{incident.description}</p>
              {canManage ? (
                <div className="mt-5 grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-2">
                  <label className="text-xs font-medium text-zinc-500">Lifecycle status
                    <select aria-label={`Status for ${incident.title}`} value={incident.status} onChange={async (event) => {
                      const updated = await updateIncident(incident, { status: event.target.value })
                      if (updated) setSuccess('Incident status updated.')
                    }} className={`mt-2 ${fieldClass}`}>
                      <option>Open</option><option>Investigating</option><option>Mitigated</option><option>Resolved</option>
                    </select>
                  </label>
                  {user?.role === 'Admin' && (
                    <label className="text-xs font-medium text-zinc-500">Assignee
                      <select aria-label={`Assignee for ${incident.title}`} value={incident.assignee?._id ?? ''} onChange={(event) => updateIncident(incident, { assigneeId: event.target.value || null })} className={`mt-2 ${fieldClass}`}>
                        <option value="">Unassigned</option>
                        {users.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                      </select>
                    </label>
                  )}
                  {incident.status === 'Resolved' && (
                    <div className="sm:col-span-2">
                      <label htmlFor={`resolution-${incident._id}`} className="mb-2 block text-xs font-medium text-zinc-400">Resolution notes</label>
                      <textarea id={`resolution-${incident._id}`} aria-label={`Resolution for ${incident.title}`} value={resolutionDrafts[incident._id] ?? incident.resolution ?? ''} placeholder="Describe the resolution, recovery actions, and follow-up" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [incident._id]: event.target.value }))} className={`min-h-24 ${fieldClass}`} />
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button type="button" onClick={() => saveResolution(incident)} disabled={savingResolution === incident._id} className="rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-medium text-[#07120d] transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60">
                          {savingResolution === incident._id ? 'Saving...' : resolutionButtonLabel(incident, resolutionDrafts)}
                        </button>
                        {incident.resolution && <span className="text-xs text-zinc-500">Resolution saved</span>}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-4 border-t border-white/[0.07] pt-4 text-xs text-zinc-500">
                  Status: <span className="text-zinc-300">{incident.status}</span> · Assignee: <span className="text-zinc-300">{incident.assignee?.name || 'Unassigned'}</span>
                </p>
              )}
              {incident.status === 'Resolved' && incident.resolution && !canManage && (
                <div className="mt-4 rounded-lg border border-emerald-400/10 bg-emerald-400/[0.04] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300/80">Resolution</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-300">{incident.resolution}</p>
                </div>
              )}
            </article>
          ))
        )}
      </section>
    </div>
  )
}
