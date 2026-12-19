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
  const [resolutionDrafts, setResolutionDrafts] = useState({})
  const [savingResolution, setSavingResolution] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let mounted = true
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
          setError(requestError.response?.data?.error?.message ?? 'Unable to load incidents.')
        }
      })
    return () => {
      mounted = false
    }
  }, [user?.role])

  async function createIncident(event) {
    event.preventDefault()
    setError('')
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
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to create incident.')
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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-indigo-600">Response</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Incidents</h1>
        <p className="mt-2 text-sm text-slate-500">
          Track severity, ownership, lifecycle status, and resolution.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {success}
        </p>
      )}

      {canCreate && (
        <form
          onSubmit={createIncident}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2"
        >
          <select
            required
            aria-label="Project"
            value={form.projectId}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                projectId: event.target.value,
                serviceId: '',
              }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select project</option>
            {projects.map((project) => (
              <option key={project._id} value={project._id}>{project.name}</option>
            ))}
          </select>
          <select
            aria-label="Affected service"
            value={form.serviceId}
            onChange={(event) =>
              setForm((current) => ({ ...current, serviceId: event.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">No affected service</option>
            {filteredServices.map((service) => (
              <option key={service._id} value={service._id}>
                {service.name} · {service.environment}
              </option>
            ))}
          </select>
          <input
            required
            aria-label="Incident title"
            placeholder="Incident title"
            value={form.title}
            onChange={(event) =>
              setForm((current) => ({ ...current, title: event.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Severity"
            value={form.severity}
            onChange={(event) =>
              setForm((current) => ({ ...current, severity: event.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option>SEV1</option>
            <option>SEV2</option>
            <option>SEV3</option>
            <option>SEV4</option>
          </select>
          <textarea
            required
            aria-label="Description"
            placeholder="Describe impact and current observations"
            value={form.description}
            onChange={(event) =>
              setForm((current) => ({ ...current, description: event.target.value }))
            }
            className="min-h-24 rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-2"
          />
          {user?.role === 'Admin' && (
            <select
              aria-label="Assignee"
              value={form.assigneeId}
              onChange={(event) =>
                setForm((current) => ({ ...current, assigneeId: event.target.value }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Unassigned</option>
              {users.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.role}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            className="justify-self-start rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white"
          >
            Create incident
          </button>
        </form>
      )}

      <div className="space-y-3">
        {incidents.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
            No incidents recorded.
          </p>
        ) : (
          incidents.map((incident) => (
            <article
              key={incident._id}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row">
                <div>
                  <p className="text-base font-semibold text-slate-900">{incident.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {incident.project?.name}
                    {incident.service ? ` · ${incident.service.name}` : ''}
                    {' · '}Created {new Date(incident.openedAt).toLocaleString()}
                  </p>
                </div>
                <span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {incident.severity}
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">{incident.description}</p>

              {canManage ? (
                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-3">
                  <select
                    aria-label={`Status for ${incident.title}`}
                    value={incident.status}
                    onChange={(event) =>
                      updateIncident(incident, { status: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option>Open</option>
                    <option>Investigating</option>
                    <option>Mitigated</option>
                    <option>Resolved</option>
                  </select>
                  {user?.role === 'Admin' && (
                    <select
                      aria-label={`Assignee for ${incident.title}`}
                      value={incident.assignee?._id ?? ''}
                      onChange={(event) =>
                        updateIncident(incident, {
                          assigneeId: event.target.value || null,
                        })
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {users.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {incident.status === 'Resolved' ? (
                    <div className="md:col-span-3">
                      <label
                        htmlFor={`resolution-${incident._id}`}
                        className="mb-2 block text-sm font-medium text-slate-700"
                      >
                        Resolution notes
                      </label>
                      <textarea
                        id={`resolution-${incident._id}`}
                        aria-label={`Resolution for ${incident.title}`}
                        value={
                          resolutionDrafts[incident._id] ??
                          incident.resolution ??
                          ''
                        }
                        placeholder="Describe the resolution, recovery actions, and follow-up"
                        onChange={(event) =>
                          setResolutionDrafts((current) => ({
                            ...current,
                            [incident._id]: event.target.value,
                          }))
                        }
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => saveResolution(incident)}
                        disabled={savingResolution === incident._id}
                        className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {savingResolution === incident._id
                          ? 'Saving...'
                          : resolutionButtonLabel(incident, resolutionDrafts)}
                      </button>
                    </div>
                  ) : (
                    <p className="self-center text-xs text-slate-500">
                      Assignee: {incident.assignee?.name || 'Unassigned'}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500">
                  Status: {incident.status} · Assignee: {incident.assignee?.name || 'Unassigned'}
                </p>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  )
}
