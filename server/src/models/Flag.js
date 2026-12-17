import mongoose from 'mongoose';
import { LIFECYCLES } from '../domain/lifecycle.js';

const { Mixed, ObjectId } = mongoose.Schema.Types;

export const FLAG_TYPES = ['boolean', 'string', 'number', 'json'];

const variationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    // Any JSON value. The request schema checks it against the flag's type; no `required` here,
    // because Mongoose would reject the valid values false, 0 and "".
    value: { type: Mixed },
  },
  { _id: false, minimize: false },
);

const flagSchema = new mongoose.Schema(
  {
    projectId: { type: ObjectId, ref: 'Project', required: true },
    key: { type: String, required: true }, // immutable: no endpoint changes it (SPEC section 3)
    name: { type: String, required: true },
    description: { type: String, default: '' },
    type: { type: String, enum: FLAG_TYPES, required: true }, // immutable
    variations: { type: [variationSchema], required: true },
    tags: { type: [String], default: [] },
    lifecycle: { type: String, enum: LIFECYCLES, required: true },
    archivedAt: { type: Date, default: null },
    // Bumped by PATCH, archive and restore only. Config writes have their own version (ADR 002).
    version: { type: Number, default: 1 },
    // Touched by every config write, in the same transaction (SPEC decision D13).
    lastConfigChangeAt: { type: Date, required: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  // minimize:false keeps an empty JSON variation value such as {} instead of dropping it.
  { timestamps: true, minimize: false },
);

// Archived flags keep their key reserved, so the same unique index covers them.
flagSchema.index({ projectId: 1, key: 1 }, { unique: true });
flagSchema.index({ projectId: 1, tags: 1 });

export const Flag = mongoose.model('Flag', flagSchema);
