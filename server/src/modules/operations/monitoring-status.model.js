import mongoose from 'mongoose'

const monitoringStatusSchema = new mongoose.Schema(
  {
    agentId: { type: String, required: true, trim: true, maxlength: 120, unique: true },
    hostname: { type: String, trim: true, maxlength: 255 },
    monitoringServiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
    serviceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
    state: {
      type: String,
      enum: ['connected', 'disconnected', 'error', 'unknown'],
      default: 'unknown',
      required: true,
    },
    running: { type: Boolean, default: false },
    stale: { type: Boolean, default: false },
    lastCollectionAt: { type: Date },
    lastCollectionError: { type: String, trim: true, maxlength: 1000, default: '' },
    lastHeartbeatAt: { type: Date },
  },
  { timestamps: true },
)

export const MonitoringStatus = mongoose.model(
  'MonitoringStatus',
  monitoringStatusSchema,
)
