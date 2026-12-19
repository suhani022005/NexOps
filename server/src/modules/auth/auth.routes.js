import bcrypt from 'bcryptjs'
import { Router } from 'express'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { authenticate, requireRole } from './auth.middleware.js'
import { User } from './user.model.js'
import { BootstrapClaim } from './bootstrap.model.js'

const authRouter = Router()

const credentialsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  role: z.enum(['Admin', 'Engineer', 'Operator', 'Viewer']).optional(),
  active: z.boolean().optional(),
})

function safeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
  }
}

function createToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN },
  )
}

authRouter.post('/register', async (request, response) => {
  const parsed = credentialsSchema
    .extend({ name: z.string().trim().min(2).max(100) })
    .safeParse(request.body)

  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid registration details.',
        details: parsed.error.flatten(),
      },
    })
  }

  const userCount = await User.countDocuments()
  if (userCount > 0) {
    return response.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'Registration is closed. Ask an Admin to create your account.',
      },
    })
  }

  let claim
  try {
    claim = await BootstrapClaim.create({ key: 'first-admin' })
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({
        error: {
          code: 'REGISTRATION_IN_PROGRESS',
          message: 'First-Admin registration is already in progress or completed.',
        },
      })
    }
    throw error
  }

  let user
  try {
    user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
      role: 'Admin',
    })
  } catch (error) {
    await BootstrapClaim.deleteOne({ _id: claim._id })
    throw error
  }

  return response.status(201).json({
    data: { token: createToken(user), user: safeUser(user) },
  })
})

authRouter.post('/login', async (request, response) => {
  const parsed = credentialsSchema
    .pick({ email: true, password: true })
    .safeParse(request.body)

  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Email and password are required.',
        details: parsed.error.flatten(),
      },
    })
  }

  const user = await User.findOne({
    email: parsed.data.email,
    active: true,
  }).select('+passwordHash')

  if (!user || !(await user.comparePassword(parsed.data.password))) {
    return response.status(401).json({
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
      },
    })
  }

  return response.json({
    data: { token: createToken(user), user: safeUser(user) },
  })
})

authRouter.get('/me', authenticate, (request, response) => {
  return response.json({ data: { user: safeUser(request.user) } })
})

authRouter.get('/users', authenticate, requireRole('Admin'), async (_request, response) => {
  const users = await User.find().sort({ createdAt: -1 })
  return response.json({ data: users.map(safeUser) })
})

authRouter.post('/users', authenticate, requireRole('Admin'), async (request, response) => {
  const schema = credentialsSchema.extend({
    name: z.string().trim().min(2).max(100),
  })
  const parsed = schema.safeParse(request.body)

  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid user details.',
        details: parsed.error.flatten(),
      },
    })
  }

  const user = await User.create({
    name: parsed.data.name,
    email: parsed.data.email,
    passwordHash: await bcrypt.hash(parsed.data.password, 12),
    role: parsed.data.role ?? 'Viewer',
    active: parsed.data.active ?? true,
  })

  return response.status(201).json({ data: safeUser(user) })
})

authRouter.patch(
  '/users/:id',
  authenticate,
  requireRole('Admin'),
  async (request, response) => {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid user id.' },
      })
    }

    const parsed = z
      .object({
        role: z.enum(['Admin', 'Engineer', 'Operator', 'Viewer']).optional(),
        active: z.boolean().optional(),
      })
      .safeParse(request.body)

    if (!parsed.success) {
      return response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid user update.' },
      })
    }

    const target = await User.findById(request.params.id)
    if (!target) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'User was not found.' },
      })
    }

    const removesAdmin = target.role === 'Admin' &&
      (parsed.data.role !== undefined && parsed.data.role !== 'Admin' ||
        parsed.data.active === false)
    if (removesAdmin) {
      const activeAdminCount = await User.countDocuments({
        role: 'Admin',
        active: true,
      })
      if (activeAdminCount <= 1) {
        return response.status(409).json({
          error: {
            code: 'LAST_ADMIN',
            message: 'The final active Admin cannot be demoted or deactivated.',
          },
        })
      }
    }

    const user = await User.findByIdAndUpdate(request.params.id, parsed.data, {
      new: true,
      runValidators: true,
    })
    if (!user) {
      return response.status(404).json({
        error: { code: 'NOT_FOUND', message: 'User was not found.' },
      })
    }

    return response.json({ data: safeUser(user) })
  },
)

export default authRouter
