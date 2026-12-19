import mongoose from 'mongoose'

const incidentSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    severity: {
      type: String,
      enum: ['SEV1', 'SEV2', 'SEV3', 'SEV4'],
      required: true,
    },
    status: {
      type: String,
      enum: ['Open', 'Investigating', 'Mitigated', 'Resolved'],
      default: 'Open',
    },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    openedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date },
    resolution: { type: String, trim: true, maxlength: 4000, default: '' },
  },
  { timestamps: true },
)

incidentSchema.index({ project: 1, status: 1, severity: 1, openedAt: -1 })

export const Incident = mongoose.model('Incident', incidentSchema)
