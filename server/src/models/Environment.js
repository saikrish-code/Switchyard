import mongoose from 'mongoose';

// Fixed set (SPEC decision D4). Order is the order they are created and listed in.
export const ENVIRONMENT_KEYS = ['development', 'production'];

const environmentSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    key: { type: String, enum: ENVIRONMENT_KEYS, required: true },
    // Only the SHA-256 of the SDK key is stored. The raw key exists once, in the creation response.
    sdkKeyHash: { type: String, required: true, select: false },
    // Safe to show: "sy_prod_" plus 4 random characters, enough to recognise a key in the UI.
    sdkKeyPrefix: { type: String, required: true },
    sdkKeyRotatedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

environmentSchema.index({ projectId: 1, key: 1 }, { unique: true });
// SDK requests authenticate by looking the hash up, so it must be unique and indexed.
environmentSchema.index({ sdkKeyHash: 1 }, { unique: true });

export const Environment = mongoose.model('Environment', environmentSchema);
