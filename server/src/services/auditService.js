import { AuditEvent } from '../models/AuditEvent.js';

/**
 * Inserts an audit event as part of the caller's transaction (ADR 003). It requires a session on
 * purpose: an event written outside the transaction could outlive a change that rolled back.
 */
export async function recordAuditEvent(event, session) {
  if (!session) throw new Error('recordAuditEvent must run inside a transaction');
  const [saved] = await AuditEvent.create([event], { session });
  return saved;
}
