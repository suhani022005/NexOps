export function buildDashboardMetrics(summary) {
  return [
    {
      label: 'Active projects',
      value: String(summary?.activeProjects ?? 0),
      note: 'Current active projects',
      icon: 'projects',
    },
    {
      label: 'Deployments today',
      value: String(summary?.deploymentsToday ?? 0),
      note: 'Recorded today',
      icon: 'deployments',
    },
    {
      label: 'Open incidents',
      value: String(summary?.openIncidents ?? 0),
      note: 'Awaiting resolution',
      icon: 'incidents',
    },
    {
      label: 'Services healthy',
      value: `${summary?.healthyServices ?? 0} / ${summary?.totalServices ?? 0}`,
      note: 'Based on recorded service health',
      icon: 'services',
    },
  ]
}
