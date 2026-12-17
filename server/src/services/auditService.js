import { encodeCursor } from '../lib/cursor.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { serializeAuditEvent } from './serializers.js';

/**
 * Inserts an audit event as part of the caller's transaction (ADR 003). It requires a session on
 * purpose: an event written outside the transaction could outlive a change that rolled back.
 */
export async function recordAuditEvent(event, session) {
  if (!session) throw new Error('recordAuditEvent must run inside a transaction');
  const [saved] = await AuditEvent.create([event], { session });
  return saved;
}

/**
 * One page of the project's audit log, newest first, as { items, meta: { nextCursor } }.
 * Filtering by environment also keeps flag events (no environment): archiving a flag or editing its
 * variations changes every environment, so hiding them would make a production log incomplete.
 */
export async function listAuditEvents({ project, query }) {
  const filter = { projectId: project.id };
  if (query.flagKey) filter.flagKey = query.flagKey;
  if (query.environment)
    filter.$or = [{ environmentKey: query.environment }, { environmentKey: null }];
  if (query.cursor) filter._id = { $lt: query.cursor };

  // One extra row tells us whether there is a next page without a second count query.
  const rows = await AuditEvent.find(filter)
    .sort({ _id: -1 })
    .limit(query.limit + 1)
    .lean();
  const page = rows.slice(0, query.limit);

  return {
    items: page.map(serializeAuditEvent),
    meta: { nextCursor: rows.length > query.limit ? encodeCursor(page.at(-1)._id) : null },
  };
}
