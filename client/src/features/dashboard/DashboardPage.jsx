import { useEffect, useRef, useState } from 'react'
import { http } from '../../api/http.js'
import { buildDashboardMetrics } from './dashboardData.js'

const formattedDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}).format(new Date())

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
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
        isReady
          ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
          : isDegraded
            ? 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
            : 'border-white/[0.08] bg-white/[0.03] text-zinc-400'
      }`}
      role="status"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </div>
  )
}

function MetricIcon({ type }) {
  const paths = {
    projects: <path d="M3.75 6.75h6l1.5 1.5h9v10.5H3.75zM3.75 6.75V4.5h6l1.5 1.5" />,
    deployments: <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" />,
    incidents: <path d="M12 3 2.8 19h18.4L12 3Zm0 5.5v5m0 2.5v.1" />,
    services: <path d="M4 19V9m8 10V5m8 14v-7M2 19h20" />,
  }
  const tone = {
    projects: 'border-violet-400/15 bg-violet-400/[0.07] text-violet-300',
    deployments: 'border-blue-400/15 bg-blue-400/[0.07] text-blue-300',
    incidents: 'border-amber-400/15 bg-amber-400/[0.07] text-amber-300',
    services: 'border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300',
  }

  return (
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${tone[type]}`}>
      <svg
        aria-hidden="true"
        className="h-[18px] w-[18px]"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
        viewBox="0 0 24 24"
      >
        {paths[type]}
      </svg>
    </span>
  )
}

function MetricCard({ metric }) {
  return (
    <article className="group min-w-0 rounded-xl border border-white/[0.08] bg-[#17171B] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-violet-400/20 hover:bg-[#1B1B20] sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-zinc-400">{metric.label}</p>
        <MetricIcon type={metric.icon} />
      </div>
      <p className="mt-5 text-3xl font-semibold tracking-tight text-zinc-100 tabular-nums sm:text-[2rem]">
        {metric.value}
      </p>
      <p className="mt-1.5 text-xs text-zinc-500">{metric.note}</p>
    </article>
  )
}

function PanelEmpty({ title, description }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center px-6 py-8 text-center">
      <span className="mb-3 grid h-9 w-9 place-items-center rounded-full border border-white/[0.08] bg-white/[0.03] text-zinc-500">
        <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 7.5h16M6.5 4v3.5m11-3.5v3.5M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1Zm3 7h3m-3 3h8" />
        </svg>
      </span>
      <p className="text-sm font-medium text-zinc-300">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-5 text-zinc-500">{description}</p>
    </div>
  )
}

function PanelLoading({ rows = 3 }) {
  return (
    <div aria-label="Loading dashboard data" className="space-y-4 p-5" role="status">
      {Array.from({ length: rows }, (_, index) => (
        <div className="flex animate-pulse items-center gap-3" key={index}>
          <span className="h-9 w-9 shrink-0 rounded-lg bg-white/[0.06]" />
          <span className="min-w-0 flex-1 space-y-2">
            <span className="block h-3 w-2/5 rounded bg-white/[0.07]" />
            <span className="block h-2.5 w-3/5 rounded bg-white/[0.05]" />
          </span>
          <span className="h-5 w-16 rounded-full bg-white/[0.06]" />
        </div>
      ))}
    </div>
  )
}

function DeploymentStatus({ status }) {
  const style =
    status === 'Succeeded'
      ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
      : status === 'Failed'
        ? 'border-red-400/20 bg-red-400/[0.07] text-red-300'
        : status === 'Rolled back'
          ? 'border-amber-400/20 bg-amber-400/[0.07] text-amber-300'
          : 'border-blue-400/20 bg-blue-400/[0.07] text-blue-300'

  return (
    <span className={`inline-flex items-center gap-1.5 self-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${style}`}>
      <span aria-hidden="true" className="h-1 w-1 rounded-full bg-current" />
      {status}
    </span>
  )
}

function ServiceHealth({ health }) {
  const style =
    health === 'Healthy'
      ? 'bg-emerald-400'
      : health === 'Down'
        ? 'bg-red-400'
        : health === 'Degraded'
          ? 'bg-amber-400'
          : 'bg-zinc-500'
  const textStyle =
    health === 'Healthy'
      ? 'text-emerald-300'
      : health === 'Down'
        ? 'text-red-300'
        : health === 'Degraded'
          ? 'text-amber-300'
          : 'text-zinc-400'

  return (
    <span className={`inline-flex shrink-0 items-center gap-2 text-xs font-medium ${textStyle}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style}`} />
      {health}
    </span>
  )
}

function telemetrySourceLabel(services) {
  const sources = [...new Set(
    services
      .map((service) => service.latestMetric?.source)
      .filter((source) => typeof source === 'string' && source.length > 0),
  )]
  if (sources.length === 0) return 'No telemetry data'
  if (sources.length > 1) return 'Mixed telemetry sources'
  if (sources[0] === 'system') return 'System telemetry'
  if (sources[0] === 'demo') return 'Simulated telemetry'
  if (sources[0] === 'manual') return 'Manual metrics'
  if (sources[0] === 'health-check') return 'Health-check data'
  return 'Unknown telemetry source'
}

export function DashboardPage() {
  const [apiStatus, setApiStatus] = useState('checking')
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const overviewRequestRef = useRef(false)
  const lastOverviewRequestAtRef = useRef(0)
  const isMountedRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true

    async function refreshOverview(skipIfRecent = false) {
      if (!isMountedRef.current || overviewRequestRef.current) return
      if (document.visibilityState === 'hidden') return
      const requestStartedAt = Date.now()
      if (
        skipIfRecent &&
        requestStartedAt - lastOverviewRequestAtRef.current < 1000
      ) return
      overviewRequestRef.current = true
      lastOverviewRequestAtRef.current = requestStartedAt
      try {
        const response = await http.get('/dashboard/overview')
        if (isMountedRef.current) {
          setSummary(response.data.data)
          setError('')
        }
      } catch (requestError) {
        if (isMountedRef.current) {
          setError(
            requestError.response?.data?.error?.message ??
              'Unable to load dashboard data.',
          )
        }
      } finally {
        overviewRequestRef.current = false
        if (isMountedRef.current) setLoading(false)
      }
    }

    http.get('/health')
      .then((response) => {
        if (isMountedRef.current) {
          setApiStatus(response.data.data.status === 'ok' ? 'ready' : 'degraded')
        }
      })
      .catch((requestError) => {
        if (isMountedRef.current) {
          setApiStatus(
            requestError.response?.data?.data?.database === 'disconnected'
              ? 'degraded'
              : 'unavailable',
          )
          setError(
            requestError.response?.data?.error?.message ??
              'Unable to load dashboard data.',
          )
        }
      })

    void refreshOverview()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshOverview()
    }, 15000)
    const handleFocus = () => void refreshOverview(true)
    window.addEventListener('focus', handleFocus)

    return () => {
      isMountedRef.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', handleFocus)
    }
  }, [])

  const metrics = buildDashboardMetrics(summary)
  const deployments = summary?.recentDeployments ?? []
  const services = summary?.services ?? []
  const telemetryLabel = telemetrySourceLabel(services)

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <section className="flex flex-col justify-between gap-5 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">
            Engineering operations
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">
            Overview
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
            A clear view of project activity, deployments, service health, and incidents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
          <p className="text-xs font-medium text-zinc-500">{formattedDate}</p>
          <ApiStatus status={apiStatus} />
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3.5 text-sm text-red-300">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-red-400/20 text-xs font-semibold">!</span>
          <div>
            <p className="font-medium">Dashboard data unavailable</p>
            <p className="mt-0.5 text-xs leading-5 text-red-200/70">{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <section aria-label="Loading operational metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <article key={metric.label} className="h-[148px] animate-pulse rounded-xl border border-white/[0.07] bg-[#17171B] p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div className="h-3 w-28 rounded bg-white/[0.07]" />
                <div className="h-9 w-9 rounded-lg bg-white/[0.06]" />
              </div>
              <div className="mt-5 h-8 w-20 rounded bg-white/[0.07]" />
              <div className="mt-2 h-2.5 w-32 rounded bg-white/[0.05]" />
            </article>
          ))}
        </section>
      ) : (
        <section aria-label="Operational metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <MetricCard key={metric.label} metric={{ ...metric, value: summary ? metric.value : '—' }} />
          ))}
        </section>
      )}

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)]">
        <article className="min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Recent deployments</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">Latest activity across environments</p>
            </div>
            <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-lg border border-blue-400/15 bg-blue-400/[0.06] text-blue-300">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0 4-4m-4 4-4-4M5 18v2h14v-2" />
              </svg>
            </span>
          </div>
          {loading ? (
            <PanelLoading />
          ) : !summary ? (
            <PanelEmpty title="Deployments unavailable" description="Deployment activity could not be loaded right now." />
          ) : deployments.length === 0 ? (
            <PanelEmpty title="No deployments recorded" description="New deployment activity will appear here when available." />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {deployments.map((deployment) => (
                <div
                  key={deployment._id}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-5 py-4 transition-colors hover:bg-white/[0.025] sm:gap-x-4 lg:grid-cols-[minmax(0,1fr)_auto_auto]"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-zinc-200">
                      {deployment.project?.name || 'Unknown project'}
                    </p>
                    <p className="mt-1 break-words text-xs text-zinc-500">
                      {deployment.version} · {deployment.environment}
                    </p>
                  </div>
                  <DeploymentStatus status={deployment.status} />
                  {deployment.deployedAt ? (
                    <time
                      className="col-start-1 text-[11px] text-zinc-500 sm:text-xs lg:col-start-auto lg:whitespace-nowrap lg:text-right"
                      dateTime={deployment.deployedAt}
                      title={new Date(deployment.deployedAt).toLocaleString()}
                    >
                      {new Date(deployment.deployedAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </time>
                  ) : (
                    <span className="col-start-1 text-[11px] text-zinc-600 sm:text-xs lg:col-start-auto lg:text-right">
                      Time unavailable
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Service health</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">Status by environment</p>
            </div>
            <span className="rounded-full border border-amber-400/15 bg-amber-400/[0.05] px-2.5 py-1 text-[10px] font-medium text-amber-300/80">
              {telemetryLabel}
            </span>
          </div>
          {loading ? (
            <PanelLoading />
          ) : !summary ? (
            <PanelEmpty title="Service data unavailable" description="Service status could not be loaded right now." />
          ) : services.length === 0 ? (
            <PanelEmpty title="No services configured" description="Add a service to begin viewing its health and recorded metrics." />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {services.map((service) => {
                const metric = service.latestMetric
                const hasMetricValues = ['cpuPercent', 'memoryPercent', 'storagePercent']
                  .some((key) => metric?.[key] != null)
                const hasResponseTime = service.lastResponseTimeMs != null
                return (
                  <div
                    key={service._id}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-white/[0.025]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-zinc-200">{service.name}</p>
                      <p className="mt-1 break-words text-xs text-zinc-500">
                        {service.project?.name ? `${service.project.name} · ` : ''}
                        {service.environment}
                      </p>
                    </div>
                    <ServiceHealth health={service.health} />
                    {hasMetricValues || hasResponseTime ? (
                      <div className="col-span-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-white/[0.05] pt-2 text-[10px] tabular-nums text-zinc-500 sm:text-[11px]">
                        {metric?.cpuPercent != null && (
                          <span>CPU <b className="font-medium text-zinc-300">{metric.cpuPercent}%</b></span>
                        )}
                        {metric?.memoryPercent != null && (
                          <span>Memory <b className="font-medium text-zinc-300">{metric.memoryPercent}%</b></span>
                        )}
                        {metric?.storagePercent != null && (
                          <span>Storage <b className="font-medium text-zinc-300">{metric.storagePercent}%</b></span>
                        )}
                        {hasResponseTime && (
                          <span>HTTP response <b className="font-medium text-zinc-300">{service.lastResponseTimeMs} ms</b></span>
                        )}
                      </div>
                    ) : (
                      <span className="col-span-2 border-t border-white/[0.05] pt-2 text-[10px] text-zinc-600">
                        No metrics recorded
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </article>
      </section>
    </div>
  )
}
