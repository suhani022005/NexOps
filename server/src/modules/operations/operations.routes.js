import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { authenticate, requireRole } from '../auth/auth.middleware.js'
import { Project } from '../projects/project.model.js'
import { Repository } from '../projects/repository.model.js'
import { Deployment } from './deployment.model.js'
import { MetricReading } from './metric.model.js'
import { Service } from './service.model.js'

const operationsRouter = Router()
operationsRouter.use((request, response, next) => {
  if (
    request.path === '/deployments' ||
    request.path.startsWith('/deployments/') ||
    request.path === '/services' ||
    request.path.startsWith('/services/')
  ) {
    return authenticate(request, response, next)
  }
  return next()
})

const objectId = z.string().refine((value) => mongoose.isValidObjectId(value))
const environmentSchema = z.enum(['Development', 'Staging', 'Production'])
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
  const parsed = z.object({
    projectId: objectId,
    name: z.string().trim().min(1).max(120),
    environment: environmentSchema,
    health: z.enum(['Healthy', 'Degraded', 'Down', 'Unknown']).optional(),
  }).safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service details.' },
    })
  }
  const project = await findProjectById(parsed.data.projectId, response)
  if (!project) return
  const service = await Service.create({
    project: project._id,
    name: parsed.data.name,
    environment: parsed.data.environment,
    health: parsed.data.health ?? 'Unknown',
  })
  await service.populate('project', 'name')
  return response.status(201).json({ data: service })
})

operationsRouter.patch('/services/:id', requireRole('Admin', 'Operator'), async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
    })
  }
  const parsed = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    health: z.enum(['Healthy', 'Degraded', 'Down', 'Unknown']).optional(),
  }).safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service update.' },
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
  return response.json({ data: service })
})

operationsRouter.get('/services/:id/metrics', async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid service id.' },
    })
  }
  const limit = Math.min(Math.max(Number(request.query.limit) || 24, 1), 200)
  const readings = await MetricReading.find({ service: request.params.id })
    .sort({ recordedAt: -1 })
    .limit(limit)
  return response.json({ data: readings.reverse() })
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
    })
    service.lastCheckAt = reading.recordedAt
    await service.save()
    return response.status(201).json({ data: reading })
  },
)

export default operationsRouter
