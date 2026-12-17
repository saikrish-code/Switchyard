import mongoose from 'mongoose';

const { Mixed, ObjectId } = mongoose.Schema.Types;

// Subdocuments have no _id: rules carry their own `id`, and the others are positional.
const SUB = { _id: false, minimize: false };

const rolloutEntrySchema = new mongoose.Schema(
  { variation: { type: String, required: true }, weight: { type: Number, required: true } },
  SUB,
);

// A serve is a fixed variation OR a rollout, never both. `default: undefined` stops Mongoose from
// adding `rollout: []` to a fixed serve, which the evaluator would reject as "both" (SPEC section 3).
const serveSchema = new mongoose.Schema(
  {
    variation: { type: String },
    rollout: { type: [rolloutEntrySchema], default: undefined },
  },
  SUB,
);

const targetSchema = new mongoose.Schema(
  { variation: { type: String, required: true }, values: { type: [String], default: [] } },
  SUB,
);

const clauseSchema = new mongoose.Schema(
  {
    attribute: { type: String, required: true },
    operator: { type: String, required: true },
    values: { type: [Mixed], default: [] }, // strings, numbers or booleans, checked per operator by the request schema
    negate: { type: Boolean, default: false },
  },
  SUB,
);

const ruleSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    description: { type: String, default: '' },
    clauses: { type: [clauseSchema], default: [] },
    serve: { type: serveSchema, required: true },
  },
  SUB,
);

const flagConfigSchema = new mongoose.Schema(
  {
    projectId: { type: ObjectId, ref: 'Project', required: true },
    flagId: { type: ObjectId, ref: 'Flag', required: true },
    environmentId: { type: ObjectId, ref: 'Environment', required: true },
    enabled: { type: Boolean, default: false },
    offVariation: { type: String, required: true },
    targets: { type: [targetSchema], default: [] },
    rules: { type: [ruleSchema], default: [] },
    fallthrough: { type: serveSchema, required: true },
    // Random per config, never changes: changing it would move every user to a new bucket (D6).
    salt: { type: String, required: true },
    // The optimistic-concurrency token (ADR 002). Only the conditional update in configService changes it.
    version: { type: Number, default: 1 },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
);

flagConfigSchema.index({ flagId: 1, environmentId: 1 }, { unique: true });
flagConfigSchema.index({ environmentId: 1 }); // the SDK payload reads a whole environment

export const FlagConfig = mongoose.model('FlagConfig', flagConfigSchema);
