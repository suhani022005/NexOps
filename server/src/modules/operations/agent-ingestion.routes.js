import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { MonitoringAgent } from './monitoring-agent.model.js'
import { MonitoringStatus } from './monitoring-status.model.js'
import { MetricReading } from './metric.model.js'
import { Service } from './service.model.js'

const ingestionRouter = Router()

const ingestionSchema = z.object({
  cycleId: z.string().trim().min(1).max(128),
  recordedAt: z.string().datetime(),
  hostname: z.string().trim().min(1).max(255),
  cpuPercent: z.number().min(0).max(100),
  memoryPercent: z.number().min(0).max(100),
  storagePercent: z.number().min(0).max(100),
})

function timingSafeMatch(left, right) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  if (leftBuffer.length !== rightBuffer.length) return false
  return crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

ingestionRouter.post('/monitoring/ingest', async (request, response) => {
  const agentIdHeader = request.headers['x-agent-id']
  const credentialHeader = request.headers['x-agent-credential']
  if (typeof agentIdHeader !== 'string' || typeof credentialHeader !== 'string') {
    return response.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Agent authentication is required.' },
    })
  }

  const agent = await MonitoringAgent.findOne({ agentId: agentIdHeader.trim() })
    .select('+credentialHash')
  if (!agent || !agent.enabled) {
    return response.status(401).json({
      error: { code: 'INVALID_AGENT_CREDENTIAL', message: 'Agent credential is invalid or disabled.' },
    })
  }
  let credentialMatches
  try {
    credentialMatches = await agent.compareCredential(credentialHeader)
  } catch {
    credentialMatches = false
  }
  if (!timingSafeMatch(agentIdHeader.trim(), agent.agentId) || !credentialMatches) {
    return response.status(401).json({
      error: { code: 'INVALID_AGENT_CREDENTIAL', message: 'Agent credential is invalid or disabled.' },
    })
  }

  const parsed = ingestionSchema.safeParse(request.body)
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid agent metric payload.',
        details: parsed.error.flatten(),
      },
    })
  }
  const recordedAt = new Date(parsed.data.recordedAt)
  const skew = Math.abs(Date.now() - recordedAt.getTime())
  if (skew > env.AGENT_TIMESTAMP_SKEW_MS) {
    return response.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'The collection timestamp is outside the allowed skew.' },
    })
  }

  const serverReceivedAt = new Date()
  const existingReading = await MetricReading.findOne({
    agentId: agent.agentId,
    source: 'system',
    cycleId: parsed.data.cycleId,
  }).select('_id').lean()
  await MetricReading.findOneAndUpdate(
    {
      agentId: agent.agentId,
      source: 'system',
      cycleId: parsed.data.cycleId,
    },
    {
      $set: {
        recordedAt,
        receivedAt: serverReceivedAt,
        hostname: parsed.data.hostname,
        cpuPercent: parsed.data.cpuPercent,
        memoryPercent: parsed.data.memoryPercent,
        storagePercent: parsed.data.storagePercent,
        responseTimeMs: 0,
      },
      $unset: { service: 1 },
    },
    { upsert: true, setDefaultsOnInsert: true },
  )

  const assignedServices = await Service.find({
    monitoringAgentId: agent.agentId,
  }).select('_id')
  await MonitoringStatus.findOneAndUpdate(
    { agentId: agent.agentId },
    {
      $set: {
        hostname: parsed.data.hostname,
        state: 'connected',
        running: true,
        stale: false,
        lastCollectionAt: recordedAt,
        lastCollectionError: '',
        lastHeartbeatAt: serverReceivedAt,
        serviceIds: assignedServices.map((service) => service._id),
      },
    },
    { upsert: true, setDefaultsOnInsert: true },
  )

  return response.status(existingReading ? 200 : 202).json({
    data: {
      accepted: true,
      duplicate: Boolean(existingReading),
      agentId: agent.agentId,
      cycleId: parsed.data.cycleId,
      receivedAt: serverReceivedAt,
      recordedAt,
    },
  })
})

export default ingestionRouter
