import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { authenticate, requireRole } from '../auth/auth.middleware.js'
import { Project } from './project.model.js'
import { Repository } from './repository.model.js'

const projectRouter = Router()

const projectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  status: z.enum(['active', 'archived']).optional(),
  memberIds: z.array(z.string().refine((value) => mongoose.isValidObjectId(value))).optional(),
})

const repositorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  provider: z.enum(['GitHub', 'GitLab', 'Bitbucket', 'Other']).optional(),
  url: z.string().trim().url().max(500),
  defaultBranch: z.string().trim().min(1).max(120).optional(),
})

function canManageProject(user) {
  return ['Admin', 'Engineer'].includes(user.role)
}

async function findProject(request, response) {
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid project id.' },
    })
    return null
  }

  const project = await Project.findById(request.params.id)
  if (!project) {
    response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Project was not found.' },
    })
    return null
  }
  return project
}

projectRouter.use(authenticate)

projectRouter.get('/', async (request, response) => {
  const status = request.query.status
  const query = {}
  if (status === 'active' || status === 'archived') {
    query.status = status
  }
  if (request.query.search) {
    query.name = { $regex: String(request.query.search).trim(), $options: 'i' }
  }

  const projects = await Project.find(query)
    .populate('owner', 'name email role')
    .populate('members', 'name email role')
    .sort({ updatedAt: -1 })
  return response.json({ data: projects })
})

projectRouter.post('/', requireRole('Admin', 'Engineer'), async (request, response) => {
  const parsed = projectSchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid project details.',
        details: parsed.error.flatten(),
      },
    })
  }

  const project = await Project.create({
    name: parsed.data.name,
    description: parsed.data.description ?? '',
    status: parsed.data.status ?? 'active',
    owner: request.user._id,
    members: parsed.data.memberIds ?? [],
  })
  await project.populate('owner', 'name email role')
  await project.populate('members', 'name email role')
  return response.status(201).json({ data: project })
})

projectRouter.get('/:id', async (request, response) => {
  const project = await findProject(request, response)
  if (!project) return
  await project.populate('owner', 'name email role')
  await project.populate('members', 'name email role')
  return response.json({ data: project })
})

projectRouter.patch('/:id', requireRole('Admin', 'Engineer'), async (request, response) => {
  const project = await findProject(request, response)
  if (!project) return
  if (!canManageProject(request.user)) {
    return response.status(403).json({
      error: { code: 'FORBIDDEN', message: 'You cannot update this project.' },
    })
  }

  const parsed = projectSchema.partial().safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid project details.',
        details: parsed.error.flatten(),
      },
    })
  }

  if (parsed.data.name !== undefined) project.name = parsed.data.name
  if (parsed.data.description !== undefined) project.description = parsed.data.description
  if (parsed.data.status !== undefined) project.status = parsed.data.status
  if (parsed.data.memberIds !== undefined) project.members = parsed.data.memberIds
  await project.save()
  await project.populate('owner', 'name email role')
  await project.populate('members', 'name email role')
  return response.json({ data: project })
})

projectRouter.delete('/:id', requireRole('Admin'), async (request, response) => {
  const project = await findProject(request, response)
  if (!project) return
  project.status = 'archived'
  await project.save()
  return response.json({ data: project })
})

projectRouter.get('/:id/repositories', async (request, response) => {
  const project = await findProject(request, response)
  if (!project) return
  const repositories = await Repository.find({ project: project._id }).sort({ name: 1 })
  return response.json({ data: repositories })
})

projectRouter.post('/:id/repositories', requireRole('Admin', 'Engineer'), async (request, response) => {
  const project = await findProject(request, response)
  if (!project) return
  const parsed = repositorySchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid repository details.',
        details: parsed.error.flatten(),
      },
    })
  }

  const repository = await Repository.create({
    project: project._id,
    name: parsed.data.name,
    provider: parsed.data.provider ?? 'GitHub',
    url: parsed.data.url,
    defaultBranch: parsed.data.defaultBranch ?? 'main',
  })
  return response.status(201).json({ data: repository })
})

projectRouter.patch('/repositories/:id', requireRole('Admin', 'Engineer'), async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid repository id.' },
    })
  }
  const parsed = repositorySchema.partial().safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid repository details.' },
    })
  }
  const repository = await Repository.findByIdAndUpdate(
    request.params.id,
    parsed.data,
    { new: true, runValidators: true },
  )
  if (!repository) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Repository was not found.' },
    })
  }
  return response.json({ data: repository })
})

projectRouter.delete('/repositories/:id', requireRole('Admin', 'Engineer'), async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid repository id.' },
    })
  }
  const repository = await Repository.findByIdAndDelete(request.params.id)
  if (!repository) {
    return response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Repository was not found.' },
    })
  }
  return response.status(204).send()
})

export default projectRouter
