import { Router } from 'express'
import mongoose from 'mongoose'
import authRouter from '../modules/auth/auth.routes.js'
import projectRouter from '../modules/projects/project.routes.js'
import operationsRouter from '../modules/operations/operations.routes.js'
import incidentRouter from '../modules/incidents/incident.routes.js'
import dashboardRouter from '../modules/dashboard/dashboard.routes.js'
import agentIngestionRouter from '../modules/operations/agent-ingestion.routes.js'

const apiRouter = Router()

apiRouter.use('/auth', authRouter)
apiRouter.use('/projects', projectRouter)

apiRouter.get('/health', (_request, response) => {
  const isDatabaseConnected = mongoose.connection.readyState === 1

  response.status(isDatabaseConnected ? 200 : 503).json({
    data: {
      status: isDatabaseConnected ? 'ok' : 'degraded',
      database: isDatabaseConnected ? 'connected' : 'disconnected',
    },
  })
})

apiRouter.use('/', operationsRouter)
apiRouter.use('/', agentIngestionRouter)
apiRouter.use('/incidents', incidentRouter)
apiRouter.use('/dashboard', dashboardRouter)

export default apiRouter
