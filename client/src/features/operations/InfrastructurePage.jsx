import { useCallback, useEffect, useRef, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { http } from '../../api/http.js'
import { useAuth } from '../auth/useAuth.js'

function monitoringState(statuses, selected) {
  if (!selected) return { label: 'No Service Selected', tone: 'unknown', detail: 'Select a service to view monitoring.' }
  if (!statuses || statuses.length === 0) {
    return { label: 'Not Monitored', tone: 'unknown', detail: 'No monitoring agent status has been recorded.' }
  }
  const matchingStatus = statuses.find((status) => {
    const serviceIds = Array.isArray(status.serviceIds) ? status.serviceIds : []
    return (
      (status.monitoringServiceId && String(status.monitoringServiceId) === String(selected._id)) ||
      serviceIds.some((serviceId) => String(serviceId) === String(selected._id)) ||
      (selected.monitoringAgentId && status.agentId === selected.monitoringAgentId)
    )
  })
  if (!matchingStatus) {
    return { label: 'Not Monitored', tone: 'unknown', detail: 'No monitoring agent is associated with this service.' }
  }
  if (matchingStatus.state === 'disconnected') {
    return { label: 'Disconnected', tone: 'down', detail: 'The monitoring agent is disconnected.' }
  }
  if (matchingStatus.stale) {
    return { label: 'Stale', tone: 'degraded', detail: 'The latest collection is outside the freshness window.' }
  }
  if (matchingStatus.state === 'error') {
    return { label: 'Unknown', tone: 'degraded', detail: matchingStatus.lastCollectionError || 'Metric collection reported an error.' }
  }
  if (matchingStatus.running) {
    return { label: 'Live', tone: 'healthy', detail: 'The monitoring agent is connected.' }
  }
  return { label: 'Unknown', tone: 'unknown', detail: 'Monitoring state is unknown.' }
}

function HealthBadge({ health }) {
  const label =
    health === 'Down'
      ? 'Unhealthy'
      : health || 'Unknown'
  const style =
    health === 'Healthy'
      ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
      : health === 'Degraded'
        ? 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
        : health === 'Down'
          ? 'border-red-400/20 bg-red-400/[0.07] text-red-300'
          : 'border-zinc-400/20 bg-zinc-400/[0.07] text-zinc-300'
  const dot =
    health === 'Healthy'
      ? 'bg-emerald-400'
      : health === 'Degraded'
        ? 'bg-amber-400'
        : health === 'Down'
          ? 'bg-red-400'
          : 'bg-zinc-500'
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium ${style}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  )
}

function MonitoringBadge({ state }) {
  const tone =
    state.tone === 'healthy'
      ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
      : state.tone === 'degraded'
        ? 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
        : state.tone === 'down'
          ? 'border-red-400/20 bg-red-400/[0.07] text-red-300'
          : 'border-zinc-400/20 bg-zinc-400/[0.07] text-zinc-300'
  const dot =
    state.tone === 'healthy'
      ? 'bg-emerald-400'
      : state.tone === 'degraded'
        ? 'bg-amber-400'
        : state.tone === 'down'
          ? 'bg-red-400'
          : 'bg-zinc-500'
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {state.label}
    </span>
  )
}

export function InfrastructurePage() {
  const { user } = useAuth()
  const canManage = ['Admin', 'Operator'].includes(user?.role)
  const [projects, setProjects] = useState([])
  const [services, setServices] = useState([])
  const [agents, setAgents] = useState([])
  const [selected, setSelected] = useState(null)
  const [latest, setLatest] = useState(null)
  const [metrics, setMetrics] = useState([])
  const [healthHistory, setHealthHistory] = useState([])
  const [statuses, setStatuses] = useState([])
  const [monitoringStatus, setMonitoringStatus] = useState(null)
  const [form, setForm] = useState({
    projectId: '',
    name: '',
    environment: 'Production',
    health: 'Unknown',
    healthCheckUrl: '',
    monitoringAgentId: '',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingService, setEditingService] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [environmentFilter, setEnvironmentFilter] = useState('All')
  const [search, setSearch] = useState('')
  const pollingRef = useRef(false)
  const pageMountedRef = useRef(true)
  const monitoringRequestRef = useRef(0)
  const loadMonitoringRef = useRef(null)
  const selectedServiceRef = useRef(null)
  const serviceRefreshRef = useRef(false)
  const lastServiceRefreshAtRef = useRef(0)

  const applyServiceList = useCallback((serviceList) => {
    setServices(serviceList)
    const selectedId = selectedServiceRef.current?._id
    if (!selectedId) return
    const refreshedSelection = serviceList.find((service) => service._id === selectedId)
    if (refreshedSelection) {
      selectedServiceRef.current = refreshedSelection
      setSelected(refreshedSelection)
      return
    }
    selectedServiceRef.current = null
    monitoringRequestRef.current += 1
    setSelected(null)
    setLatest(null)
    setMetrics([])
    setHealthHistory([])
    setStatuses([])
    setMonitoringStatus(null)
    setLastUpdated(null)
    setRefreshing(false)
  }, [])

  const loadInfrastructure = useCallback(async () => {
    if (serviceRefreshRef.current) return
    serviceRefreshRef.current = true
    lastServiceRefreshAtRef.current = Date.now()
    try {
      const requests = [
        http.get('/projects'),
        http.get('/services'),
      ]
      if (canManage) requests.push(http.get('/monitoring/agents'))
      const responses = await Promise.all(requests)
      const projectResponse = responses[0]
      const serviceResponse = responses[1]
      if (pageMountedRef.current) {
        setProjects(projectResponse.data.data)
        applyServiceList(serviceResponse.data.data)
        if (canManage) setAgents(responses[2]?.data.data || [])
      }
    } catch (requestError) {
      if (pageMountedRef.current) {
        setError(requestError.response?.data?.error?.message ?? 'Unable to load infrastructure.')
      }
    } finally {
      serviceRefreshRef.current = false
      if (pageMountedRef.current) setLoading(false)
    }
  }, [applyServiceList, canManage])

  const refreshServices = useCallback(async (skipIfRecent = false) => {
    if (!pageMountedRef.current || serviceRefreshRef.current) return
    const requestStartedAt = Date.now()
    if (
      skipIfRecent &&
      requestStartedAt - lastServiceRefreshAtRef.current < 1000
    ) return
    serviceRefreshRef.current = true
    lastServiceRefreshAtRef.current = requestStartedAt
    try {
      const response = await http.get('/services')
      if (pageMountedRef.current) applyServiceList(response.data.data)
    } catch (requestError) {
      if (pageMountedRef.current) {
        setError(requestError.response?.data?.error?.message ?? 'Unable to refresh services.')
      }
    } finally {
      serviceRefreshRef.current = false
    }
  }, [applyServiceList])

  const loadMonitoring = useCallback(async (service) => {
    if (!pageMountedRef.current || !service || pollingRef.current) return
    const requestId = ++monitoringRequestRef.current
    const serviceId = service._id
    pollingRef.current = true
    setRefreshing(true)
    try {
      const [statusResponse, latestResponse, historyResponse, healthHistoryResponse] = await Promise.all([
        http.get('/monitoring/status'),
        http.get(`/services/${service._id}/metrics/latest`),
        http.get(`/services/${service._id}/metrics`, {
          params: { source: 'system', limit: 200 },
        }),
        http.get(`/services/${service._id}/metrics`, {
          params: { source: 'health-check', limit: 200 },
        }),
      ])
      if (
        !pageMountedRef.current ||
        monitoringRequestRef.current !== requestId ||
        selectedServiceRef.current?._id !== serviceId
      ) return
      const statusPayload = statusResponse.data.data
      const statusList = Array.isArray(statusPayload)
        ? statusPayload
        : statusPayload?.statuses || []
      setStatuses(statusList)
      setMonitoringStatus(statusPayload)
      setLatest(latestResponse.data.data || null)
      setMetrics(
        (historyResponse.data.data || []).map((item) => ({
          ...item,
          time: item.recordedAt
            ? new Date(item.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Unknown',
        })),
      )
      setHealthHistory(
        (healthHistoryResponse.data.data || []).map((item) => ({
          ...item,
          time: item.recordedAt
            ? new Date(item.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Unknown',
        })),
      )
      setLastUpdated(new Date())
    } catch (requestError) {
      if (
        pageMountedRef.current &&
        monitoringRequestRef.current === requestId &&
        selectedServiceRef.current?._id === serviceId
      ) {
        setError(requestError.response?.data?.error?.message ?? 'Unable to refresh monitoring data.')
      }
    } finally {
      pollingRef.current = false
      const nextSelected = selectedServiceRef.current
      if (
        pageMountedRef.current &&
        nextSelected &&
        nextSelected._id !== serviceId
      ) {
        void loadMonitoringRef.current?.(nextSelected)
      }
      if (
        pageMountedRef.current &&
        monitoringRequestRef.current === requestId &&
        selectedServiceRef.current?._id === serviceId
      ) setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadMonitoringRef.current = loadMonitoring
  }, [loadMonitoring])

  useEffect(() => {
    pageMountedRef.current = true
    void loadInfrastructure()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshServices()
    }, 15000)
    const handleFocus = () => {
      if (document.visibilityState === 'hidden') return
      void refreshServices(true)
      if (selectedServiceRef.current) {
        void loadMonitoring(selectedServiceRef.current)
      }
    }
    window.addEventListener('focus', handleFocus)
    return () => {
      pageMountedRef.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', handleFocus)
    }
  }, [loadInfrastructure, loadMonitoring, refreshServices])

  const selectedServiceId = selected?._id
  useEffect(() => {
    if (!selectedServiceId) {
      selectedServiceRef.current = null
      return undefined
    }
    const currentSelected = selectedServiceRef.current
    if (!currentSelected || currentSelected._id !== selectedServiceId) {
      return undefined
    }
    const timer = window.setInterval(() => {
      if (selectedServiceRef.current) {
        void loadMonitoring(selectedServiceRef.current)
      }
    }, 15000)
    return () => {
      if (selectedServiceRef.current?._id === selectedServiceId) {
        selectedServiceRef.current = null
        monitoringRequestRef.current += 1
      }
      window.clearInterval(timer)
    }
  }, [loadMonitoring, selectedServiceId])

  async function selectService(service) {
    setSelected(service)
    selectedServiceRef.current = service
    setLatest(null)
    setMetrics([])
    setHealthHistory([])
    setError('')
    void loadMonitoring(service)
  }

  function startEditingService(service) {
    setEditingService(service)
    setForm({
      projectId: service.project?._id || '',
      name: service.name || '',
      environment: service.environment || 'Production',
      health: service.health || 'Unknown',
      healthCheckUrl: service.healthCheckUrl || '',
      monitoringAgentId: service.monitoringAgentId || '',
    })
    setFormOpen(true)
  }

  function closeServiceForm() {
    setFormOpen(false)
    setEditingService(null)
    setForm({
      projectId: '',
      name: '',
      environment: 'Production',
      health: 'Unknown',
      healthCheckUrl: '',
      monitoringAgentId: '',
    })
  }

  async function submitService(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const response = editingService
        ? await http.patch(`/services/${editingService._id}`, form)
        : await http.post('/services', form)
      setServices((current) => editingService
        ? current.map((service) => service._id === editingService._id ? response.data.data : service)
        : [...current, response.data.data],
      )
      if (editingService && selected?._id === editingService._id) {
        setSelected(response.data.data)
      }
      setForm({
        projectId: '',
        name: '',
        environment: 'Production',
        health: 'Unknown',
        healthCheckUrl: '',
        monitoringAgentId: '',
      })
      setEditingService(null)
      setFormOpen(false)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to save service.')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredServices = services.filter((service) => {
    const matchesEnvironment =
      environmentFilter === 'All' || service.environment === environmentFilter
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      service.name?.toLowerCase().includes(query) ||
      service.project?.name?.toLowerCase().includes(query)
    return matchesEnvironment && matchesSearch
  })

  const state = monitoringState(statuses, selected)
  const latestTimestamp = latest?.recordedAt
    ? new Date(latest.recordedAt).toLocaleString()
    : 'No reading recorded'

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">Infrastructure</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">Infrastructure monitoring</h1>
          <p className="mt-2 text-sm text-zinc-400">Genuine machine metrics and configured endpoint health checks.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonitoringBadge state={state} />
          <span className="text-xs text-zinc-500">
            {refreshing
              ? 'Refreshing...'
              : lastUpdated
                ? `Updated ${lastUpdated.toLocaleTimeString()}`
                : 'Awaiting first refresh'}
          </span>
          {canManage && (
            <button type="button" onClick={() => { setEditingService(null); setForm({ projectId: '', name: '', environment: 'Production', health: 'Unknown', healthCheckUrl: '', monitoringAgentId: '' }); setFormOpen(true) }} className="inline-flex h-10 items-center justify-center rounded-lg bg-violet-500 px-4 text-sm font-medium text-white shadow-lg shadow-violet-950/20 transition hover:bg-violet-400">
              Add service
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="ml-4 text-xs text-red-200/70 hover:text-red-100">Dismiss</button>
        </div>
      )}

      {formOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-8" role="dialog" aria-modal="true" aria-labelledby="service-form-title">
          <button type="button" aria-label="Close service form" className="absolute inset-0 cursor-default" onClick={closeServiceForm} />
          <form onSubmit={submitService} className="relative z-10 w-full max-w-lg rounded-xl border border-white/[0.08] bg-[#18181B] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="service-form-title" className="text-lg font-semibold text-zinc-100">{editingService ? 'Edit monitored service' : 'Add monitored service'}</h2><p className="mt-1 text-xs text-zinc-500">Configure an optional real HTTP health endpoint.</p></div>
              <button type="button" aria-label="Close" onClick={closeServiceForm} className="rounded-lg border border-white/[0.08] p-2 text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200">×</button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Project
                <select required aria-label="Project" value={form.projectId} onChange={(event) => setForm((current) => ({ ...current, projectId: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option value="">Select project</option>
                  {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-zinc-400">Service name
                <input required placeholder="Service name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
              </label>
              <label className="text-xs font-medium text-zinc-400">Environment
                <select aria-label="Environment" value={form.environment} onChange={(event) => setForm((current) => ({ ...current, environment: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option>Development</option><option>Staging</option><option>Production</option>
                </select>
              </label>
              <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Health-check URL
                <input type="url" placeholder="http://localhost:5000/api/v1/health" value={form.healthCheckUrl} onChange={(event) => setForm((current) => ({ ...current, healthCheckUrl: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
              </label>
              <label className="text-xs font-medium text-zinc-400 sm:col-span-2">Monitoring agent
                <select aria-label="Monitoring agent" value={form.monitoringAgentId} onChange={(event) => setForm((current) => ({ ...current, monitoringAgentId: event.target.value }))} className="mt-2 w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-violet-400/40">
                  <option value="">Not monitored</option>
                  {agents.filter((agent) => agent.enabled).map((agent) => (
                    <option key={agent.agentId} value={agent.agentId}>
                      {agent.agentId}{agent.hostname ? ` · ${agent.hostname}` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={closeServiceForm} className="rounded-lg border border-white/[0.08] px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]">Cancel</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Saving...' : editingService ? 'Save changes' : 'Add service'}</button>
            </div>
          </form>
        </div>
      )}

      <section className="grid gap-4 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.4fr)]">
        <article className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
          <div className="border-b border-white/[0.07] px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div><h2 className="text-sm font-semibold text-zinc-100">Services</h2><p className="mt-1 text-xs text-zinc-500">{filteredServices.length} configured</p></div>
            </div>
            <div className="mt-3 flex gap-2">
              <input aria-label="Search services" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search services" className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
              <select aria-label="Filter environment" value={environmentFilter} onChange={(event) => setEnvironmentFilter(event.target.value)} className="h-9 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-300 outline-none">
                <option>All</option><option>Development</option><option>Staging</option><option>Production</option>
              </select>
            </div>
          </div>
          {loading ? (
            <div role="status" className="space-y-3 p-5">{[0, 1, 2].map((row) => <div key={row} className="h-16 animate-pulse rounded-lg bg-white/[0.04]" />)}</div>
          ) : filteredServices.length === 0 ? (
            <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-zinc-300">No services found</p><p className="mt-1 text-xs text-zinc-500">Adjust the filters or add a configured service.</p></div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredServices.map((service) => (
                <div key={service._id} className={`flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.025] ${selected?._id === service._id ? 'border-l-2 border-violet-400 bg-violet-400/[0.04]' : 'border-l-2 border-transparent'}`}>
                  <button type="button" onClick={() => selectService(service)} className="min-w-0 flex-1 text-left">
                    <span className="block break-words text-sm font-medium text-zinc-200">{service.name}</span>
                    <span className="mt-1 block break-words text-xs text-zinc-500">{service.project?.name} · {service.environment}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    <HealthBadge health={service.health} />
                    {canManage && (
                      <button type="button" onClick={() => startEditingService(service)} className="rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.05]">Edit</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="min-w-0 rounded-xl border border-white/[0.08] bg-[#151518] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-sm font-semibold text-zinc-100">{selected?.name || 'Live metrics'}</h2><p className="mt-1 text-xs text-zinc-500">{selected ? `${selected.environment} · system source` : 'Select a service to view monitoring data'}</p></div>
            {selected && (
              <div className="flex items-center gap-2">
                <MonitoringBadge state={state} />
                {canManage && (
                  <button type="button" onClick={() => startEditingService(selected)} className="rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]">Edit service</button>
                )}
              </div>
            )}
          </div>

          {!selected ? (
            <div className="flex min-h-72 items-center justify-center text-center"><div><p className="text-sm font-medium text-zinc-300">Select a service</p><p className="mt-1 text-xs text-zinc-500">Monitoring data is displayed only for the selected service.</p></div></div>
          ) : state.label === 'Not Monitored' ? (
            <div className="flex min-h-72 items-center justify-center text-center"><div><p className="text-sm font-medium text-zinc-300">Not monitored</p><p className="mt-1 max-w-sm text-xs leading-5 text-zinc-500">Configure a real HTTP health-check URL or assign a monitoring service before live metrics can be collected.</p></div></div>
          ) : !latest ? (
            <div className="flex min-h-72 items-center justify-center text-center"><div><p className="text-sm font-medium text-zinc-300">No data available</p><p className="mt-1 max-w-sm text-xs leading-5 text-zinc-500">No genuine system metrics have been recorded for this service.</p></div></div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['CPU', latest.cpuPercent == null ? 'No data' : `${latest.cpuPercent}%`, 'text-violet-300'],
                  ['Memory', latest.memoryPercent == null ? 'No data' : `${latest.memoryPercent}%`, 'text-blue-300'],
                  ['Disk', latest.storagePercent == null ? 'No data' : `${latest.storagePercent}%`, 'text-amber-300'],
                  ['Response', selected.lastResponseTimeMs == null ? 'No data' : `${selected.lastResponseTimeMs} ms`, 'text-zinc-300'],
                ].map(([label, value, color]) => (
                  <div key={label} className="rounded-lg border border-white/[0.07] bg-[#101014] px-3 py-3">
                    <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600">{label}</p>
                    <p className={`mt-1 text-sm font-semibold ${color}`}>{value}</p>
                    <p className="mt-1 text-[10px] text-zinc-600">Source: Live system</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-zinc-500">Latest system reading: {latestTimestamp}</p>
              {state.label === 'Stale' || state.label === 'Disconnected' || state.label === 'Unknown' ? (
                <p className="mt-2 text-xs text-amber-300/80">{state.detail}</p>
              ) : null}
              {metrics.length === 0 ? (
                <p className="mt-5 text-xs text-zinc-500">No persisted system history is available.</p>
              ) : (
                <div className="mt-5 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={metrics}>
                      <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                      <XAxis dataKey="time" stroke="#71717a" tick={{ fill: '#71717a', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} stroke="#71717a" tick={{ fill: '#71717a', fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: '#18181B', border: '1px solid rgba(255,255,255,.08)', borderRadius: 8, color: '#e4e4e7' }} />
                      <Legend wrapperStyle={{ color: '#a1a1aa', fontSize: 11 }} />
                      <Line type="monotone" dataKey="cpuPercent" name="CPU %" stroke="#8B5CF6" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="memoryPercent" name="Memory %" stroke="#3B82F6" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="storagePercent" name="Disk %" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              {healthHistory.length > 0 ? (
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-medium text-zinc-300">HTTP response time</p>
                    <p className="text-[10px] text-zinc-600">Source: health check</p>
                  </div>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={healthHistory}>
                        <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                        <XAxis dataKey="time" stroke="#71717a" tick={{ fill: '#71717a', fontSize: 11 }} />
                        <YAxis stroke="#71717a" tick={{ fill: '#71717a', fontSize: 11 }} />
                        <Tooltip contentStyle={{ background: '#18181B', border: '1px solid rgba(255,255,255,.08)', borderRadius: 8, color: '#e4e4e7' }} />
                        <Line type="monotone" dataKey="responseTimeMs" name="Response ms" stroke="#34d399" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-zinc-500">No persisted health-check history is available.</p>
              )}
            </>
          )}
        </article>
      </section>

      {monitoringStatus && (
        <p className="text-right text-[10px] text-zinc-600">Monitoring status refreshes every 15 seconds</p>
      )}
    </div>
  )
}
