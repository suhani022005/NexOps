import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'

const metrics = [
  { label: 'Active projects', value: '12', note: '+2 this month' },
  { label: 'Deployments today', value: '8', note: 'Across 3 environments' },
  { label: 'Open incidents', value: '3', note: '1 needs attention' },
  { label: 'Services healthy', value: '18 / 20', note: '2 degraded' },
]

const deployments = [
  { project: 'Payments API', version: 'v2.8.1', environment: 'Production', status: 'Succeeded', time: '10:42 AM' },
  { project: 'Customer Portal', version: 'v1.14.0', environment: 'Staging', status: 'Succeeded', time: '9:18 AM' },
  { project: 'Identity Service', version: 'v3.2.4', environment: 'Production', status: 'In progress', time: '8:56 AM' },
]

const services = [
  { name: 'API Gateway', environment: 'Production', health: 'Healthy', latency: '42 ms' },
  { name: 'Payments Worker', environment: 'Production', health: 'Degraded', latency: '380 ms' },
  { name: 'Web Application', environment: 'Staging', health: 'Healthy', latency: '65 ms' },
]

const formattedDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}).format(new Date())

function SampleLabel() {
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
      Sample data
    </span>
  )
}

function ApiStatus({ status }) {
  const isReady = status === 'ready'
  const isDegraded = status === 'degraded'
  const isChecking = status === 'checking'
  const label = isReady
    ? 'API connected'
    : isDegraded
      ? 'API running · MongoDB disconnected'
      : isChecking
        ? 'Checking API…'
        : 'API unavailable'

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${
        isReady
          ? 'bg-emerald-50 text-emerald-700'
          : isDegraded
            ? 'bg-amber-50 text-amber-700'
            : 'bg-slate-100 text-slate-600'
      }`}
      role="status"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </div>
  )
}

export function DashboardPage() {
  const [apiStatus, setApiStatus] = useState('checking')

  useEffect(() => {
    let isMounted = true

    http
      .get('/health')
      .then(({ data }) => {
        if (isMounted) {
          setApiStatus(data.data.status === 'ok' ? 'ready' : 'degraded')
        }
      })
      .catch((error) => {
        if (isMounted) {
          setApiStatus(
            error.response?.data?.data?.status === 'degraded'
              ? 'degraded'
              : 'unavailable',
          )
        }
      })

    return () => {
      isMounted = false
    }
  }, [])

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-indigo-600">{formattedDate}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
            Operations overview
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            A snapshot of projects, deployments, services, and incidents.
          </p>
        </div>
        <ApiStatus status={apiStatus} />
      </section>

      <section aria-label="Operational metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article
            key={metric.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm font-medium text-slate-500">{metric.label}</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
              {metric.value}
            </p>
            <p className="mt-2 text-xs text-slate-500">{metric.note}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Recent deployments</h2>
              <p className="mt-1 text-xs text-slate-500">Latest activity across environments</p>
            </div>
            <SampleLabel />
          </div>
          <div className="divide-y divide-slate-100">
            {deployments.map((deployment) => (
              <div
                key={`${deployment.project}-${deployment.version}`}
                className="grid grid-cols-[1fr_auto] gap-3 px-5 py-4 sm:grid-cols-[1fr_auto_auto]"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {deployment.project}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {deployment.version} · {deployment.environment}
                  </p>
                </div>
                <span
                  className={`self-center rounded-full px-2.5 py-1 text-xs font-medium ${
                    deployment.status === 'Succeeded'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-blue-50 text-blue-700'
                  }`}
                >
                  {deployment.status}
                </span>
                <span className="hidden self-center text-xs text-slate-400 sm:block">
                  {deployment.time}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Service health</h2>
              <p className="mt-1 text-xs text-slate-500">Status by environment</p>
            </div>
            <SampleLabel />
          </div>
          <div className="divide-y divide-slate-100">
            {services.map((service) => (
              <div
                key={service.name}
                className="flex items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">{service.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {service.environment} · {service.latency}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    service.health === 'Healthy'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {service.health}
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>

      <p className="text-center text-xs text-slate-400">
        Operational figures on this starter dashboard are illustrative sample data.
      </p>
    </div>
  )
}
