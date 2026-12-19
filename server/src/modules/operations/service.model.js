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
    lastCheckAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
)

serviceSchema.index({ project: 1, name: 1, environment: 1 }, { unique: true })

export const Service = mongoose.model('Service', serviceSchema)
