import mongoose from 'mongoose';
import { ROLES } from '../lib/roles.js';

// Members are embedded: they are always read together with the project and stay few.
const memberSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true },
  },
  { _id: false },
);

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    members: { type: [memberSchema], required: true },
  },
  { timestamps: true },
);

// "My projects" lookup.
projectSchema.index({ 'members.userId': 1 });

export const Project = mongoose.model('Project', projectSchema);
