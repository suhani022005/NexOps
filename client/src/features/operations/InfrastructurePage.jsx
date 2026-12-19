import { useEffect, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { http } from '../../api/http.js'
import { useAuth } from '../auth/useAuth.js'

export function InfrastructurePage() {
  const { user } = useAuth()
  const canManage = ['Admin', 'Operator'].includes(user?.role)
  const [projects, setProjects] = useState([])
  const [services, setServices] = useState([])
  const [selected, setSelected] = useState(null)
  const [metrics, setMetrics] = useState([])
  const [form, setForm] = useState({ projectId: '', name: '', environment: 'Production', health: 'Unknown' })
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    Promise.all([http.get('/projects'), http.get('/services')])
      .then(([projectResponse, serviceResponse]) => {
        if (mounted) {
          setProjects(projectResponse.data.data)
          setServices(serviceResponse.data.data)
        }
      })
      .catch((requestError) => {
        if (mounted) setError(requestError.response?.data?.error?.message ?? 'Unable to load infrastructure.')
      })
    return () => { mounted = false }
  }, [])

  async function selectService(service) {
    setSelected(service)
    const response = await http.get(`/services/${service._id}/metrics`)
    setMetrics(response.data.data.map((item) => ({ ...item, time: new Date(item.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })))
  }

  async function createService(event) {
    event.preventDefault()
    setError('')
    try {
      const response = await http.post('/services', form)
      setServices((current) => [...current, response.data.data])
      setForm({ projectId: '', name: '', environment: 'Production', health: 'Unknown' })
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to create service.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-indigo-600">Infrastructure</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Service health</h1>
        <p className="mt-2 text-sm text-slate-500">Metrics shown here are simulated demo data, not live cloud telemetry.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {canManage && (
        <form onSubmit={createService} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4">
          <select required aria-label="Project" value={form.projectId} onChange={(event) => setForm((current) => ({ ...current, projectId: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select project</option>
            {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
          </select>
          <input required placeholder="Service name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select aria-label="Environment" value={form.environment} onChange={(event) => setForm((current) => ({ ...current, environment: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option>Development</option><option>Staging</option><option>Production</option>
          </select>
          <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Add service</button>
        </form>
      )}
      <section className="grid gap-5 lg:grid-cols-[1fr_1.5fr]">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold text-slate-900">Services</h2></div>
          {services.length === 0 ? <p className="p-5 text-sm text-slate-500">No services configured.</p> : (
            <div className="divide-y divide-slate-100">
              {services.map((service) => (
                <button type="button" key={service._id} onClick={() => selectService(service)} className={`flex w-full items-center justify-between px-5 py-4 text-left hover:bg-slate-50 ${selected?._id === service._id ? 'bg-indigo-50' : ''}`}>
                  <span><span className="block text-sm font-medium text-slate-800">{service.name}</span><span className="mt-1 block text-xs text-slate-500">{service.project?.name} · {service.environment}</span></span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{service.health}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">{selected?.name || 'Metric history'}</h2><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">Demo data</span></div>
          {metrics.length === 0 ? <p className="mt-5 text-sm text-slate-500">Select a service or add metric readings.</p> : (
            <div className="mt-5 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={metrics}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" /><YAxis domain={[0, 100]} /><Tooltip /><Legend />
                  <Line type="monotone" dataKey="cpuPercent" name="CPU %" stroke="#4f46e5" /><Line type="monotone" dataKey="memoryPercent" name="Memory %" stroke="#0891b2" /><Line type="monotone" dataKey="storagePercent" name="Storage %" stroke="#d97706" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
