import mongoose from 'mongoose'

const bootstrapSchema = new mongoose.Schema(
  {
    key: { type: String, enum: ['first-admin'], required: true, unique: true },
  },
  { timestamps: true },
)

export const BootstrapClaim = mongoose.model('BootstrapClaim', bootstrapSchema)
