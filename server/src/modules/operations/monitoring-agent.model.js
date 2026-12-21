import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'

const monitoringAgentSchema = new mongoose.Schema(
  {
    agentId: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    hostname: { type: String, trim: true, maxlength: 255, default: '' },
    credentialHash: { type: String, required: true, select: false },
    enabled: { type: Boolean, default: true },
    revokedAt: { type: Date },
    lastHeartbeatAt: { type: Date },
  },
  { timestamps: true },
)

monitoringAgentSchema.methods.compareCredential = function compareCredential(credential) {
  return bcrypt.compare(credential, this.credentialHash)
}

monitoringAgentSchema.set('toJSON', {
  transform(_document, value) {
    delete value.credentialHash
    return value
  },
})

export const MonitoringAgent = mongoose.model('MonitoringAgent', monitoringAgentSchema)
