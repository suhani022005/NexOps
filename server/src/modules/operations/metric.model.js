import mongoose from 'mongoose'

const metricSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    recordedAt: { type: Date, default: Date.now },
    cpuPercent: { type: Number, required: true, min: 0, max: 100 },
    memoryPercent: { type: Number, required: true, min: 0, max: 100 },
    storagePercent: { type: Number, required: true, min: 0, max: 100 },
    responseTimeMs: { type: Number, min: 0, max: 3600000, default: 0 },
  },
  { timestamps: false },
)

metricSchema.index({ service: 1, recordedAt: -1 })

export const MetricReading = mongoose.model('MetricReading', metricSchema)
