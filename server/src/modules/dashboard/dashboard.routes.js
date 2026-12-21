import { Router } from 'express'
import { authenticate } from '../auth/auth.middleware.js'
import { Incident } from '../incidents/incident.model.js'
import { Deployment } from '../operations/deployment.model.js'
import {
  MetricReading,
  buildLiveSystemMetricQuery,
} from '../operations/metric.model.js'
import { Service } from '../operations/service.model.js'
import { MonitoringStatus } from '../operations/monitoring-status.model.js'
import { Project } from '../projects/project.model.js'

const dashboardRouter = Router()
dashboardRouter.use(authenticate)

dashboardRouter.get('/overview', async (_request, response) => {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)

  const [projects, deploymentsToday, openIncidents, services, recentDeployments] =
    await Promise.all([
      Project.countDocuments({ status: 'active' }),
      Deployment.countDocuments({ deployedAt: { $gte: startOfToday } }),
      Incident.countDocuments({ status: { $ne: 'Resolved' } }),
      Service.find().populate('project', 'name').sort({ name: 1 }),
      Deployment.find()
        .populate('project', 'name')
        .populate('repository', 'name defaultBranch')
        .populate('deployedBy', 'name email')
        .sort({ deployedAt: -1 })
        .limit(5),
    ])

  const servicesWithMetrics = await Promise.all(
    services.map(async (service) => {
      let agentId = service.monitoringAgentId || ''
      if (!agentId) {
        const status = await MonitoringStatus.findOne({
          $or: [
            { monitoringServiceId: service._id },
            { serviceIds: service._id },
          ],
        }).sort({ updatedAt: -1 }).lean()
        agentId = status?.agentId || ''
      }
      let latestMetric = agentId
        ? await MetricReading.findOne(buildLiveSystemMetricQuery(agentId))
          .sort({ recordedAt: -1 })
          .lean()
        : null
      if (!latestMetric) {
        latestMetric = await MetricReading.findOne({
          service: service._id,
          source: 'system',
        })
          .sort({ recordedAt: -1 })
          .lean()
      }
      return {
        ...service.toObject(),
        latestMetric,
      }
    }),
  )

  return response.json({
    data: {
      activeProjects: projects,
      deploymentsToday,
      openIncidents,
      healthyServices: servicesWithMetrics.filter(
        (service) => service.health === 'Healthy',
      ).length,
      totalServices: servicesWithMetrics.length,
      recentDeployments,
      services: servicesWithMetrics,
    },
  })
})

export default dashboardRouter
