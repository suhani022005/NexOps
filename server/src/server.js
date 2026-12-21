import app from './app.js'
import mongoose from 'mongoose'
import { connectToDatabase } from './config/database.js'
import { env } from './config/env.js'
import {
  startMonitoringWorker,
  stopMonitoringWorker,
} from './modules/operations/monitoring.worker.js'

try {
  await connectToDatabase()
} catch (error) {
  console.error(
    `Unable to connect to MongoDB at the configured URI: ${error.message}`,
  )
  process.exit(1)
}

const server = app.listen(env.PORT, () => {
  console.log(`NexOps API listening on http://localhost:${env.PORT}`)
  startMonitoringWorker()
})

let shuttingDown = false

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`Received ${signal}; shutting down NexOps API.`)
  stopMonitoringWorker()
  server.close(() => {
    mongoose.disconnect().finally(() => process.exit(0))
  })
  setTimeout(() => process.exit(1), 10000).unref()
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))
