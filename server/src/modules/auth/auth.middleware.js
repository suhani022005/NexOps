import jwt from 'jsonwebtoken'
import { env } from '../../config/env.js'
import { User } from './user.model.js'

export async function authenticate(request, response, next) {
  const authorization = request.headers.authorization
  if (!authorization?.startsWith('Bearer ')) {
    return response.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
    })
  }

  try {
    const payload = jwt.verify(authorization.slice(7), env.JWT_SECRET)
    const user = await User.findById(payload.sub)
    if (!user?.active) {
      return response.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Account is unavailable.' },
      })
    }

    request.user = user
    return next()
  } catch {
    return response.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Authentication token is invalid or expired.',
      },
    })
  }
}

export function requireRole(...roles) {
  return (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission for this action.',
        },
      })
    }
    return next()
  }
}
