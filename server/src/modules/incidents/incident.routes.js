import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { authenticate, requireRole } from '../auth/auth.middleware.js'
import { User } from '../auth/user.model.js'
import { Project } from '../projects/project.model.js'
import { Service } from '../operations/service.model.js'
import { Incident } from './incident.model.js'

const incidentRouter = Router()
incidentRouter.use(authenticate)

const objectId = z.string().refine((value) => mongoose.isValidObjectId(value))

export const incidentCreateSchema = z.object({
  projectId: objectId,
  serviceId: objectId.optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(3).max(4000),
  severity: z.enum(['SEV1', 'SEV2', 'SEV3', 'SEV4']),
  assigneeId: objectId.optional(),
})

export const incidentUpdateSchema = z.object({
  severity: z.enum(['SEV1', 'SEV2', 'SEV3', 'SEV4']).optional(),
  status: z.enum(['Open', 'Investigating', 'Mitigated', 'Resolved']).optional(),
  assigneeId: objectId.nullable().optional(),
  resolution: z.string().trim().max(4000).optional(),
})

incidentRouter.get('/', async (request, response) => {
  const query = {}
  if (mongoose.isValidObjectId(request.query.project)) query.project = request.query.project
  if (['SEV1', 'SEV2', 'SEV3', 'SEV4'].includes(request.query.severity)) {
    query.severity = request.query.severity
  }
  if (['Open', 'Investigating', 'Mitigated', 'Resolved'].includes(request.query.status)) {
    query.status = request.query.status
  }
  const incidents = await Incident.find(query)
    .populate('project', 'name')
    .populate('service', 'name environment')
    .populate('assignee', 'name email role')
    .populate('createdBy', 'name email role')
    .sort({ openedAt: -1 })
    .limit(200)
  return response.json({ data: incidents })
})

incidentRouter.post('/', async (request, response) => {
  const parsed = incidentCreateSchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid incident details.',
        details: parsed.error.flatten(),
      },
    })
  }

  const project = await Project.findById(parsed.data.projectId)
  if (!project) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Project was not found.' },
    })
  }

  let service
  if (parsed.data.serviceId) {
    service = await Service.findOne({
      _id: parsed.data.serviceId,
      project: project._id,
    })
    if (!service) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Service was not found for this project.' },
      })
    }
  }

  let assignee
  if (parsed.data.assigneeId) {
    assignee = await User.findById(parsed.data.assigneeId)
    if (!assignee?.active) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Assignee was not found.' },
      })
    }
  }

  const incident = await Incident.create({
    project: project._id,
    service: service?._id,
    title: parsed.data.title,
    description: parsed.data.description,
    severity: parsed.data.severity,
    assignee: assignee?._id,
    createdBy: request.user._id,
  })
  await incident.populate('project', 'name')
  await incident.populate('service', 'name environment')
  await incident.populate('assignee', 'name email role')
  await incident.populate('createdBy', 'name email role')
  return response.status(201).json({ data: incident })
})

incidentRouter.get('/:id', async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid incident id.' },
    })
  }
  const incident = await Incident.findById(request.params.id)
    .populate('project', 'name')
    .populate('service', 'name environment')
    .populate('assignee', 'name email role')
    .populate('createdBy', 'name email role')
  if (!incident) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Incident was not found.' },
    })
  }
  return response.json({ data: incident })
})

incidentRouter.patch(
  '/:id',
  requireRole('Admin', 'Engineer', 'Operator'),
  async (request, response) => {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid incident id.' },
      })
    }

    const parsed = incidentUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid incident update.',
          details: parsed.error.flatten(),
        },
      })
    }

    const incident = await Incident.findById(request.params.id)
    if (!incident) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Incident was not found.' },
      })
    }

    if (request.user.role === 'Engineer') {
      const isAssignee =
        incident.assignee?.toString() === request.user._id.toString()
      const isCreator =
        incident.createdBy?.toString() === request.user._id.toString()
      if (!isAssignee && !isCreator) {
        return response.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Engineers can update only incidents assigned to or created by them.',
          },
        })
      }
    }

    if (parsed.data.assigneeId !== undefined) {
      if (parsed.data.assigneeId === null) {
        incident.assignee = undefined
      } else {
        const assignee = await User.findById(parsed.data.assigneeId)
        if (!assignee?.active) {
          return response.status(404).json({
            error: { code: 'NOT_FOUND', message: 'Assignee was not found.' },
          })
        }
        incident.assignee = assignee._id
      }
    }
    if (parsed.data.severity !== undefined) incident.severity = parsed.data.severity
    if (parsed.data.status !== undefined) incident.status = parsed.data.status
    if (parsed.data.resolution !== undefined) incident.resolution = parsed.data.resolution

    if (incident.status === 'Resolved') {
      incident.resolvedAt = incident.resolvedAt ?? new Date()
    } else {
      incident.resolvedAt = undefined
    }

    await incident.save()
    await incident.populate('project', 'name')
    await incident.populate('service', 'name environment')
    await incident.populate('assignee', 'name email role')
    await incident.populate('createdBy', 'name email role')
    return response.json({ data: incident })
  },
)

export default incidentRouter
