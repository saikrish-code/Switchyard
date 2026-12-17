import mongoose from 'mongoose';

const { Mixed, ObjectId } = mongoose.Schema.Types;

// Append-only (SPEC section 3, ADR 003): nothing updates or deletes these. Only SDK key rotation
// writes events for now; config and flag changes arrive with their endpoints and use the same model.
const auditEventSchema = new mongoose.Schema(
  {
    projectId: { type: ObjectId, ref: 'Project', required: true },
    // Null when the change is not tied to one environment or one flag. Keys are copied so the log
    // reads without joins and survives later renames.
    environmentId: { type: ObjectId, ref: 'Environment', default: null },
    environmentKey: { type: String, default: null },
    flagId: { type: ObjectId, ref: 'Flag', default: null },
    flagKey: { type: String, default: null },
    actor: {
      userId: { type: ObjectId, ref: 'User', required: true },
      email: { type: String, required: true },
    },
    action: { type: String, required: true },
    before: { type: Mixed, default: null },
    after: { type: Mixed, default: null },
    diff: { type: [Mixed], default: [] },
    versionFrom: { type: Number, default: null },
    versionTo: { type: Number, default: null },
    comment: { type: String, default: null },
    revertedEventId: { type: ObjectId, ref: 'AuditEvent', default: null },
  },
  // minimize:false keeps empty objects such as {} in before/after. No updatedAt: events never change.
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);

auditEventSchema.index({ projectId: 1, _id: -1 }); // project audit log, newest first
auditEventSchema.index({ flagId: 1, _id: -1 }); // flag history

export const AuditEvent = mongoose.model('AuditEvent', auditEventSchema);
