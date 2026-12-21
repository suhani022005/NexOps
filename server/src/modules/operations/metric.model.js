import mongoose from 'mongoose'
import { env } from '../../config/env.js'

const metricSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: false },
    recordedAt: { type: Date, default: Date.now },
    receivedAt: { type: Date },
    source: {
      type: String,
      enum: ['system', 'health-check', 'manual', 'demo'],
      default: 'manual',
    },
    agentId: { type: String, trim: true, maxlength: 120 },
    hostname: { type: String, trim: true, maxlength: 255 },
    cycleId: { type: String, trim: true, maxlength: 128 },
    cpuPercent: { type: Number, min: 0, max: 100 },
    memoryPercent: { type: Number, min: 0, max: 100 },
    storagePercent: { type: Number, min: 0, max: 100 },
    responseTimeMs: { type: Number, min: 0, max: 3600000, default: 0 },
    httpStatus: { type: Number, min: 100, max: 599 },
  },
  { timestamps: false },
)

metricSchema.index({ service: 1, recordedAt: -1 })
metricSchema.index({ source: 1, recordedAt: -1 })
metricSchema.index({ agentId: 1, recordedAt: -1 })
metricSchema.index(
  { agentId: 1, source: 1, cycleId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      agentId: { $exists: true },
      source: 'system',
      cycleId: { $exists: true },
    },
  },
)
metricSchema.index(
  { recordedAt: 1 },
  { expireAfterSeconds: env.METRICS_RETENTION_DAYS * 24 * 60 * 60 },
)

export const MetricReading = mongoose.model('MetricReading', metricSchema)

export function normalizeMetricSource(reading) {
  const value = typeof reading?.toObject === 'function'
    ? reading.toObject()
    : { ...reading }
  return {
    ...value,
    source: value.source || 'manual',
  }
}

export function buildLiveSystemMetricQuery(agentId) {
  return agentId
    ? { agentId, source: 'system' }
    : { agentId: null, source: 'system' }
}
