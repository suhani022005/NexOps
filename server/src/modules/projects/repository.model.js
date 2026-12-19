import mongoose from 'mongoose'

const repositorySchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    provider: {
      type: String,
      enum: ['GitHub', 'GitLab', 'Bitbucket', 'Other'],
      default: 'GitHub',
    },
    url: { type: String, required: true, trim: true, maxlength: 500 },
    defaultBranch: { type: String, trim: true, maxlength: 120, default: 'main' },
  },
  { timestamps: true },
)

repositorySchema.index({ project: 1, name: 1 }, { unique: true })

export const Repository = mongoose.model('Repository', repositorySchema)
