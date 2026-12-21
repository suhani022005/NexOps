import { Router } from 'express'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { z } from 'zod'
import { authenticate, requireRole } from '../auth/auth.middleware.js'
import { Project } from '../projects/project.model.js'
import { Repository } from '../projects/repository.model.js'
import { Deployment } from './deployment.model.js'
import { MetricReading, normalizeMetricSource } from './metric.model.js'
import { buildLiveSystemMetricQuery } from './metric.model.js'
import { Service } from './service.model.js'
import { MonitoringStatus } from './monitoring-status.model.js'
import { MonitoringAgent } from './monitoring-agent.model.js'
import { env } from '../../config/env.js'

const operationsRouter = Router()
operationsRouter.use((request, response, next) => {
  if (
    request.path === '/deployments' ||
    request.path.startsWith('/deployments/') ||
    request.path === '/services' ||
    request.path.startsWith('/services/') ||
    request.path === '/monitoring/status' ||
    request.path.startsWith('/monitoring/status/') ||
    request.path === '/monitoring/agents' ||
    request.path.startsWith('/monitoring/agents/')
  ) {
    return authenticate(request, response, next)
  }
  return next()
})

const objectId = z.string().refine((value) => mongoose.isValidObjectId(value))
const environmentSchema = z.enum(['Development', 'Staging', 'Production'])
const healthCheckUrlSchema = z.string().trim().max(2048).refine((value) => {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}, 'healthCheckUrl must be a valid HTTP or HTTPS URL.')

export const agentRegistrationSchema = z.object({
  agentId: z.string().trim().min(1).max(120).optional(),
  hostname: z.string().trim().min(1).max(255).optional(),
})

export const agentUpdateSchema = z.object({
  hostname: z.string().trim().min(1).max(255).optional(),
  enabled: z.boolean().optional(),
})

export const agentAssignmentSchema = z.object({
  serviceIds: z.array(objectId).max(100),
})

export const serviceCreateSchema = z.object({
  projectId: objectId,
  name: z.string().trim().min(1).max(120),
  environment: environmentSchema,
  health: z.enum(['Healthy', 'Degraded', 'Down', 'Unknown']).optional(),
  healthCheckUrl: healthCheckUrlSchema.optional(),
  monitoringAgentId: z.string().trim().max(120).optional(),
})

export const serviceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  health: z.enum(['Healthy', 'Degraded', 'Down', 'Unknown']).optional(),
  healthCheckUrl: healthCheckUrlSchema.optional(),
  monitoringAgentId: z.string().trim().max(120).optional(),
})
export const deploymentCreateSchema = z.object({
  projectId: objectId,
  repositoryId: objectId.optional(),
  environment: environmentSchema,
  version: z.string().trim().min(1).max(120),
  status: z.enum(['Pending', 'In progress', 'Succeeded', 'Failed', 'Rolled back']).optional(),
  deployedAt: z.coerce.date().optional(),
  notes: z.string().trim().max(2000).optional(),
})

async function findProjectById(id, response) {
  if (!mongoose.isValidObjectId(id)) {
    response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid project id.' },
    })
    return null
  }
  const project = await Project.findById(id)
  if (!project) {
    response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Project was not found.' },
    })
  }
  return project
}

export async function validateAndApplyAgentAssignment(
  service,
  agentId,
  response,
  {
    ServiceModel = Service,
    StatusModel = MonitoringStatus,
    AgentModel = MonitoringAgent,
  } = {},
) {
  if (!agentId) {
    await ServiceModel.updateOne({ _id: service._id }, { $set: { monitoringAgentId: '' } })
    await StatusModel.updateMany(
      {
        $or: [
          { serviceIds: service._id },
          { monitoringServiceId: service._id },
        ],
      },
      {
        $pull: { serviceIds: service._id },
        $unset: { monitoringServiceId: 1 },
      },
    )
    return true
  }
  const agent = await AgentModel.findOne({
    agentId,
    enabled: true,
  }).select('agentId hostname')
  if (!agent) {
    response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Enabled monitoring agent was not found.' },
    })
    return false
  }
  await ServiceModel.updateOne(
    { _id: service._id },
    { $set: { monitoringAgentId: agent.agentId } },
  )
  await StatusModel.updateMany(
    {
      agentId: { $ne: agent.agentId },
      $or: [
        { serviceIds: service._id },
        { monitoringServiceId: service._id },
      ],
    },
    {
      $pull: { serviceIds: service._id },
      $unset: { monitoringServiceId: 1 },
    },
  )
  await StatusModel.findOneAndUpdate(
    { agentId: agent.agentId },
    {
      $addToSet: { serviceIds: service._id },
      $set: { hostname: agent.hostname || '' },
    },
    { upsert: true, setDefaultsOnInsert: true },
  )
  return true
}

operationsRouter.get('/deployments', async (request, response) => {
  const query = {}
  if (mongoose.isValidObjectId(request.query.project)) query.project = request.query.project
  if (['Development', 'Staging', 'Production'].includes(request.query.environment)) {
    query.environment = request.query.environment
  }
  if (['Pending', 'In progress', 'Succeeded', 'Failed', 'Rolled back'].includes(request.query.status)) {
    query.status = request.query.status
  }
  const deployments = await Deployment.find(query)
    .populate('project', 'name')
    .populate('repository', 'name defaultBranch')
    .populate('deployedBy', 'name email')
    .sort({ deployedAt: -1 })
    .limit(200)
  return response.json({ data: deployments })
})

operationsRouter.post(
  '/deployments',
  requireRole('Admin', 'Engineer', 'Operator'),
  async (request, response) => {
    const parsed = deploymentCreateSchema.safeParse(request.body)

    if (!parsed.success) {
      return response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid deployment details.',
          details: parsed.error.flatten(),
        },
      })
    }

    const project = await findProjectById(parsed.data.projectId, response)
    if (!project) return

    let repository
    if (parsed.data.repositoryId) {
      repository = await Repository.findOne({
        _id: parsed.data.repositoryId,
        project: project._id,
      })
      if (!repository) {
        return response.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Repository was not found for this project.' },
        })
      }
    }

    const deployment = await Deployment.create({
      project: project._id,
      repository: repository?._id,
      environment: parsed.data.environment,
      version: parsed.data.version,
      status: parsed.data.status ?? 'Pending',
      deployedBy: request.user._id,
      deployedAt: parsed.data.deployedAt ?? new Date(),
      notes: parsed.data.notes ?? '',
    })
    await deployment.populate('project', 'name')
    await deployment.populate('repository', 'name defaultBranch')
    await deployment.populate('deployedBy', 'name email')
    return response.status(201).json({ data: deployment })
  },
)

operationsRouter.get('/deployments/:id', async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid deployment id.' },
    })
  }
  const deployment = await Deployment.findById(request.params.id)
    .populate('project', 'name')
    .populate('repository', 'name defaultBranch')
    .populate('deployedBy', 'name email')
  if (!deployment) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Deployment was not found.' },
    })
  }
  return response.json({ data: deployment })
})

operationsRouter.patch(
  '/deployments/:id',
  requireRole('Admin', 'Engineer', 'Operator'),
  async (request, response) => {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid deployment id.' },
      })
    }
    const parsed = z.object({
      status: z.enum(['Pending', 'In progress', 'Succeeded', 'Failed', 'Rolled back']).optional(),
      notes: z.string().trim().max(2000).optional(),
    }).safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid deployment update.' },
      })
    }
    const deployment = await Deployment.findByIdAndUpdate(
      request.params.id,
      parsed.data,
      { new: true, runValidators: true },
    )
      .populate('project', 'name')
      .populate('repository', 'name defaultBranch')
      .populate('deployedBy', 'name email')
    if (!deployment) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Deployment was not found.' },
      })
    }
    return response.json({ data: deployment })
  },
)

operationsRouter.get('/services', async (request, response) => {
  const query = {}
  if (mongoose.isValidObjectId(request.query.project)) query.project = request.query.project
  if (['Development', 'Staging', 'Production'].includes(request.query.environment)) {
    query.environment = request.query.environment
  }
  const services = await Service.find(query).populate('project', 'name').sort({ name: 1 })
  return response.json({ data: services })
})

operationsRouter.post('/services', requireRole('Admin', 'Operator'), async (request, response) => {
  const parsed = serviceCreateSchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service details.' },
    })
  }
  const project = await findProjectById(parsed.data.projectId, response)
  if (!project) return
  if (parsed.data.monitoringAgentId) {
    const agent = await MonitoringAgent.findOne({
      agentId: parsed.data.monitoringAgentId,
      enabled: true,
    }).select('agentId')
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Enabled monitoring agent was not found.' },
      })
    }
  }
  const service = await Service.create({
    project: project._id,
    name: parsed.data.name,
    environment: parsed.data.environment,
    health: parsed.data.health ?? 'Unknown',
    healthCheckUrl: parsed.data.healthCheckUrl ?? '',
    monitoringAgentId: parsed.data.monitoringAgentId ?? '',
  })
  if (parsed.data.monitoringAgentId) {
    await validateAndApplyAgentAssignment(
      service,
      parsed.data.monitoringAgentId,
      response,
    )
  }
  await service.populate('project', 'name')
  return response.status(201).json({ data: service })
})

operationsRouter.patch('/services/:id', requireRole('Admin', 'Operator'), async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
    })
  }
  const parsed = serviceUpdateSchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service update.' },
    })
  }
  if (parsed.data.monitoringAgentId) {
    const agent = await MonitoringAgent.findOne({
      agentId: parsed.data.monitoringAgentId,
      enabled: true,
    }).select('agentId')
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Enabled monitoring agent was not found.' },
      })
    }
  }
  const previousService = await Service.findById(request.params.id).select('monitoringAgentId')
  if (!previousService) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Service was not found.' },
    })
  }
  const service = await Service.findByIdAndUpdate(request.params.id, parsed.data, {
    new: true,
    runValidators: true,
  }).populate('project', 'name')
  if (!service) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Service was not found.' },
    })
  }
  if (Object.hasOwn(parsed.data, 'monitoringAgentId')) {
    if (previousService.monitoringAgentId &&
      previousService.monitoringAgentId !== parsed.data.monitoringAgentId) {
      await MonitoringStatus.updateMany(
        { agentId: previousService.monitoringAgentId },
        { $pull: { serviceIds: service._id } },
      )
    }
    await validateAndApplyAgentAssignment(
      service,
      parsed.data.monitoringAgentId,
      response,
    )
  }
  return response.json({ data: service })
})

function withMonitoringStaleness(status) {
  if (!status) return null
  const heartbeat = status.lastHeartbeatAt || status.lastCollectionAt
  const staleAfterMs = env.METRICS_COLLECTION_INTERVAL_MS * 3
  const stale = heartbeat
    ? Date.now() - new Date(heartbeat).getTime() > staleAfterMs
    : true
  return {
    ...status,
    stale: Boolean(status.running ? stale : true),
  }
}

operationsRouter.get('/monitoring/status', async (_request, response) => {
  const statuses = await MonitoringStatus.find().sort({ updatedAt: -1 }).lean()
  if (statuses.length === 0) {
    return response.json({
      data: {
        state: 'not_monitored',
        running: false,
        stale: true,
        statuses: [],
        message: 'No monitoring agent has been configured.',
      },
    })
  }
  const agentIds = statuses.map((status) => status.agentId)
  const agents = await MonitoringAgent.find({
    agentId: { $in: agentIds },
  }).select('agentId hostname enabled revokedAt')
  const agentById = new Map(agents.map((agent) => [agent.agentId, agent]))
  return response.json({
    data: statuses.map((status) => {
      const enriched = withMonitoringStaleness(status)
      const agent = agentById.get(status.agentId)
      return {
        ...enriched,
        hostname: enriched?.hostname || agent?.hostname || '',
        enabled: agent?.enabled ?? true,
        revokedAt: agent?.revokedAt || null,
      }
    }),
  })
})

operationsRouter.get('/monitoring/status/:agentId', async (request, response) => {
  const status = await MonitoringStatus.findOne({
    agentId: request.params.agentId,
  }).lean()
  if (!status) {
    return response.status(404).json({
      error: {
        code: 'NOT_MONITORED',
        message: 'No monitoring status exists for this agent.',
      },
    })
  }
  const agent = await MonitoringAgent.findOne({ agentId: status.agentId })
    .select('agentId hostname enabled revokedAt')
  return response.json({
    data: {
      ...withMonitoringStaleness(status),
      hostname: status.hostname || agent?.hostname || '',
      enabled: agent?.enabled ?? true,
      revokedAt: agent?.revokedAt || null,
    },
  })
})

operationsRouter.get('/services/:id/metrics/latest', async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
    })
  }
  const service = await Service.findById(request.params.id).select('monitoringAgentId')
  let agentId = service?.monitoringAgentId || ''
  if (!agentId) {
    const status = await MonitoringStatus.findOne({
      $or: [
        { monitoringServiceId: request.params.id },
        { serviceIds: request.params.id },
      ],
    }).sort({ updatedAt: -1 }).lean()
    agentId = status?.agentId || ''
  }
  let reading = agentId
    ? await MetricReading.findOne(buildLiveSystemMetricQuery(agentId))
      .sort({ recordedAt: -1 })
      .lean()
    : null
  if (!reading) {
    reading = await MetricReading.findOne({
      service: request.params.id,
      source: 'system',
    })
      .sort({ recordedAt: -1 })
      .lean()
  }
  if (!reading) {
    return response.json({
      data: null,
      status: 'NO_DATA_AVAILABLE',
      message: 'No genuine system metrics are available for this service.',
    })
  }
  return response.json({ data: normalizeMetricSource(reading) })
})

operationsRouter.get('/services/:id/metrics', async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
    })
  }
  const sourceOptions = ['system', 'health-check', 'manual', 'demo']
  if (request.query.source && !sourceOptions.includes(request.query.source)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid metric source.' },
    })
  }
  const service = await Service.findById(request.params.id).select('monitoringAgentId')
  let agentId = service?.monitoringAgentId || ''
  if (!agentId) {
    const status = await MonitoringStatus.findOne({
      $or: [
        { monitoringServiceId: request.params.id },
        { serviceIds: request.params.id },
      ],
    }).sort({ updatedAt: -1 }).lean()
    agentId = status?.agentId || ''
  }
  let query = agentId
    ? buildLiveSystemMetricQuery(agentId)
    : { service: request.params.id, source: 'system' }
  if (request.query.source && request.query.source !== 'system') {
    query = { service: request.params.id, source: request.query.source }
  }
  if (request.query.from || request.query.to) {
    query.recordedAt = {}
    if (request.query.from) {
      const from = new Date(request.query.from)
      if (Number.isNaN(from.getTime())) {
        return response.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid from date.' },
        })
      }
      query.recordedAt.$gte = from
    }
    if (request.query.to) {
      const to = new Date(request.query.to)
      if (Number.isNaN(to.getTime())) {
        return response.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid to date.' },
        })
      }
      query.recordedAt.$lte = to
    }
  }
  const limit = Math.min(Math.max(Number(request.query.limit) || 24, 1), 200)
  let readings = await MetricReading.find(query)
    .sort({ recordedAt: -1 })
    .limit(limit)
    .lean()
  if (
    agentId &&
    (!request.query.source || request.query.source === 'system') &&
    readings.length === 0
  ) {
    const legacyQuery = {
      service: request.params.id,
      source: 'system',
      ...(query.recordedAt ? { recordedAt: query.recordedAt } : {}),
    }
    readings = await MetricReading.find(legacyQuery)
      .sort({ recordedAt: -1 })
      .limit(limit)
      .lean()
  }
  return response.json({
    data: readings
      .map(normalizeMetricSource)
      .reverse(),
  })
})

operationsRouter.post(
  '/services/:id/metrics',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
      })
    }
    const parsed = z.object({
      cpuPercent: z.number().min(0).max(100),
      memoryPercent: z.number().min(0).max(100),
      storagePercent: z.number().min(0).max(100),
      responseTimeMs: z.number().min(0).max(3600000).optional(),
      recordedAt: z.coerce.date().optional(),
    }).safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid metric values.' },
      })
    }
    const service = await Service.findById(request.params.id)
    if (!service) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Service was not found.' },
      })
    }
    const reading = await MetricReading.create({
      service: service._id,
      ...parsed.data,
      recordedAt: parsed.data.recordedAt ?? new Date(),
      source: 'manual',
    })
    service.lastCheckAt = reading.recordedAt
    await service.save()
    return response.status(201).json({ data: reading })
  },
)

operationsRouter.get(
  '/monitoring/agents',
  requireRole('Admin', 'Operator'),
  async (_request, response) => {
    const agents = await MonitoringAgent.find().sort({ agentId: 1 }).select('-credentialHash')
    return response.json({ data: agents })
  },
)

operationsRouter.post(
  '/monitoring/agents',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    const parsed = agentRegistrationSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid monitoring agent details.',
          details: parsed.error.flatten(),
        },
      })
    }
    const agentId = parsed.data.agentId || `agent-${crypto.randomUUID()}`
    const credential = crypto.randomBytes(32).toString('hex')
    const credentialHash = await bcrypt.hash(credential, 12)
    const agent = await MonitoringAgent.create({
      agentId,
      hostname: parsed.data.hostname || '',
      credentialHash,
    })
    await MonitoringStatus.findOneAndUpdate(
      { agentId },
      {
        $set: {
          agentId,
          hostname: parsed.data.hostname || '',
          state: 'unknown',
          running: false,
          stale: true,
          serviceIds: [],
        },
      },
      { upsert: true, setDefaultsOnInsert: true },
    )
    return response.status(201).json({
      data: {
        agent: {
          id: agent._id,
          agentId: agent.agentId,
          hostname: agent.hostname,
          enabled: agent.enabled,
          createdAt: agent.createdAt,
        },
        credential,
        credentialNotice: 'Save this credential now. It will not be shown again.',
      },
    })
  },
)

operationsRouter.patch(
  '/monitoring/agents/:agentId',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    const parsed = agentUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid monitoring agent update.' },
      })
    }
    const update = { ...parsed.data }
    if (parsed.data.enabled === true) {
      update.revokedAt = null
    }
    if (parsed.data.enabled === false) {
      update.revokedAt = new Date()
    }
    const agent = await MonitoringAgent.findOneAndUpdate(
      { agentId: request.params.agentId },
      { $set: update },
      { returnDocument: 'after', runValidators: true },
    )
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Monitoring agent was not found.' },
      })
    }
    await MonitoringStatus.findOneAndUpdate(
      { agentId: agent.agentId },
      {
        $set: {
          hostname: agent.hostname,
          state: agent.enabled ? 'unknown' : 'disconnected',
          running: false,
          stale: true,
        },
      },
      { upsert: true, setDefaultsOnInsert: true },
    )
    return response.json({
      data: {
        id: agent._id,
        agentId: agent.agentId,
        hostname: agent.hostname,
        enabled: agent.enabled,
        revokedAt: agent.revokedAt,
      },
    })
  },
)

operationsRouter.post(
  '/monitoring/agents/:agentId/rotate',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    const agent = await MonitoringAgent.findOne({ agentId: request.params.agentId })
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Monitoring agent was not found.' },
      })
    }
    const credential = crypto.randomBytes(32).toString('hex')
    agent.credentialHash = await bcrypt.hash(credential, 12)
    agent.enabled = true
    agent.revokedAt = null
    await agent.save()
    return response.json({
      data: {
        credential,
        credentialNotice: 'Save this credential now. It replaces the previous credential.',
      },
    })
  },
)

operationsRouter.post(
  '/monitoring/agents/:agentId/revoke',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    const agent = await MonitoringAgent.findOneAndUpdate(
      { agentId: request.params.agentId },
      { $set: { enabled: false, revokedAt: new Date() } },
      { returnDocument: 'after' },
    )
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Monitoring agent was not found.' },
      })
    }
    await MonitoringStatus.findOneAndUpdate(
      { agentId: agent.agentId },
      { $set: { state: 'disconnected', running: false, stale: true } },
    )
    return response.json({
      data: {
        agentId: agent.agentId,
        enabled: false,
        revokedAt: agent.revokedAt,
      },
    })
  },
)

operationsRouter.put(
  '/monitoring/agents/:agentId/assignments',
  requireRole('Admin', 'Operator'),
  async (request, response) => {
    const parsed = agentAssignmentSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid service assignments.' },
      })
    }
    const agent = await MonitoringAgent.findOne({ agentId: request.params.agentId })
    if (!agent) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Monitoring agent was not found.' },
      })
    }
    const uniqueServiceIds = [...new Set(parsed.data.serviceIds)]
    const services = await Service.find({ _id: { $in: uniqueServiceIds } }).select('_id')
    if (services.length !== uniqueServiceIds.length) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'One or more assigned services were not found.' },
      })
    }
    const previousAssignments = await Service.find({
      _id: { $in: uniqueServiceIds },
      monitoringAgentId: { $ne: '' },
    }).select('monitoringAgentId')
    const affectedAgentIds = new Set([
      agent.agentId,
      ...previousAssignments
        .map((service) => service.monitoringAgentId)
        .filter((id) => id && id !== agent.agentId),
    ])
    await Service.updateMany(
      {
        monitoringAgentId: agent.agentId,
        _id: { $nin: uniqueServiceIds },
      },
      { $set: { monitoringAgentId: '' } },
    )
    if (uniqueServiceIds.length > 0) {
      await Service.updateMany(
        { _id: { $in: uniqueServiceIds } },
        { $set: { monitoringAgentId: agent.agentId } },
      )
    }
    for (const affectedAgentId of affectedAgentIds) {
      const assignedServices = await Service.find({
        monitoringAgentId: affectedAgentId,
      }).select('_id')
      await MonitoringStatus.findOneAndUpdate(
        { agentId: affectedAgentId },
        {
          $set: {
            serviceIds: assignedServices.map((service) => service._id),
            ...(affectedAgentId === agent.agentId
              ? { hostname: agent.hostname }
              : {}),
          },
        },
        { upsert: true, setDefaultsOnInsert: true },
      )
    }
    return response.json({
      data: {
        agentId: agent.agentId,
        serviceIds: services.map((service) => String(service._id)),
      },
    })
  },
)

export default operationsRouter
