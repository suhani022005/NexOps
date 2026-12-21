import mongoose from 'mongoose'

const serviceSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    environment: {
      type: String,
      enum: ['Development', 'Staging', 'Production'],
      required: true,
    },
    health: {
      type: String,
      enum: ['Healthy', 'Degraded', 'Down', 'Unknown'],
      default: 'Unknown',
    },
    healthCheckUrl: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2048,
      validate: {
        validator(value) {
          if (!value) return true
          try {
            const url = new URL(value)
            return url.protocol === 'http:' || url.protocol === 'https:'
          } catch {
            return false
          }
        },
        message: 'healthCheckUrl must be a valid HTTP or HTTPS URL.',
      },
    },
    monitoringAgentId: { type: String, trim: true, maxlength: 120, default: '' },
    lastCheckAt: { type: Date },
    lastSuccessfulCheckAt: { type: Date },
    lastCheckStatus: { type: Number, min: 100, max: 599 },
    lastResponseTimeMs: { type: Number, min: 0, max: 3600000 },
    lastCheckError: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
)

serviceSchema.index({ project: 1, name: 1, environment: 1 }, { unique: true })

export const Service = mongoose.model('Service', serviceSchema)
