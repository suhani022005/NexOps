import mongoose from 'mongoose'

const deploymentSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    repository: { type: mongoose.Schema.Types.ObjectId, ref: 'Repository' },
    environment: {
      type: String,
      enum: ['Development', 'Staging', 'Production'],
      required: true,
    },
    version: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      enum: ['Pending', 'In progress', 'Succeeded', 'Failed', 'Rolled back'],
      default: 'Pending',
    },
    deployedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deployedAt: { type: Date, default: Date.now },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
  },
  { timestamps: true },
)

deploymentSchema.index({ project: 1, environment: 1, deployedAt: -1 })

export const Deployment = mongoose.model('Deployment', deploymentSchema)
