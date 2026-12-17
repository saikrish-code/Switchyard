import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { missingVariationDetails, toConfigState } from '../domain/configState.js';
import { diffStates } from '../domain/diff.js';
import { runInTransaction } from '../db/transaction.js';
import { AppError } from '../lib/appError.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { Flag } from '../models/Flag.js';
import { FlagConfig } from '../models/FlagConfig.js';
import { recordAuditEvent } from './auditService.js';
import { findEnvironment, findFlag } from './lookups.js';
import { serializeConfig } from './serializers.js';
import {
  cleanComment,
  flagArchivedError,
  notFound,
  requireComment,
  versionConflict,
} from './writeSupport.js';

const PRODUCTION = 'production';
const REVERTABLE_ACTIONS = new Set(['config.updated', 'config.toggled', 'config.reverted']);

async function findConfig(flag, environment, session = null) {
  const config = await FlagConfig.findOne({ flagId: flag._id, environmentId: environment._id })
    .session(session)
    .lean();
  if (!config) throw notFound('Config');
  return config;
}

export async function getConfig({ project, flagKey, environmentKey }) {
  const flag = await findFlag(project.id, flagKey);
  const environment = await findEnvironment(project.id, environmentKey);
  return serializeConfig(await findConfig(flag, environment), { flagKey, environmentKey });
}

/**
 * The one place a config is written: PUT, toggle and revert all end here (SPEC section 6, ADR 002
 * and 003). In one transaction it checks, in the SPEC's order, that the flag is not archived, that
 * production changes carry a comment, that every named variation exists and that the caller saw the
 * current version. Then a conditional update guarded by `version`, the flag's lastConfigChangeAt
 * and the audit event are written together, so a change without its event cannot exist.
 *
 * The callback can run again if MongoDB reports a write conflict, so it only does database work.
 *
 * @param {object} change
 * @param {(current: object) => object} change.nextState the new editable state, from the current one
 */
function applyConfigChange({
  projectId,
  flagKey,
  environmentKey,
  actor,
  expectedVersion,
  comment,
  action,
  nextState,
  revertedEventId = null,
}) {
  return runInTransaction(async (session) => {
    const environment = await findEnvironment(projectId, environmentKey, session);
    const flag = await findFlag(projectId, flagKey, session);
    if (flag.archivedAt) throw flagArchivedError();
    if (environment.key === PRODUCTION) requireComment(comment);

    const config = await findConfig(flag, environment, session);
    const before = toConfigState(config);
    const after = nextState(before);

    const problems = missingVariationDetails(
      after,
      new Set(flag.variations.map((variation) => variation.key)),
    );
    if (problems.length > 0) {
      throw new AppError(
        422,
        'INVALID_CONFIG',
        'The config refers to variations that do not exist on this flag.',
        problems,
      );
    }

    const describe = (doc) => serializeConfig(doc, { flagKey, environmentKey });
    if (config.version !== expectedVersion) throw versionConflict(describe(config), 'config');
    if (isDeepStrictEqual(before, after)) return { config: describe(config), changed: false };

    const updated = await FlagConfig.findOneAndUpdate(
      { _id: config._id, version: expectedVersion },
      { $set: { ...after, updatedBy: actor.id }, $inc: { version: 1 } },
      { returnDocument: 'after', session },
    ).lean();
    // Another writer got in between our read and this write: same answer as the check above.
    if (!updated)
      throw versionConflict(describe(await findConfig(flag, environment, session)), 'config');

    // Touching the flag makes a concurrent archive or variation edit conflict with this write
    // instead of both passing their own checks (SPEC decision D13).
    await Flag.updateOne(
      { _id: flag._id },
      { $set: { lastConfigChangeAt: new Date() } },
      { session },
    );

    await recordAuditEvent(
      {
        projectId,
        environmentId: environment._id,
        environmentKey: environment.key,
        flagId: flag._id,
        flagKey: flag.key,
        actor: { userId: actor.id, email: actor.email },
        action,
        before,
        after,
        diff: diffStates(before, after),
        versionFrom: config.version,
        versionTo: updated.version,
        comment: cleanComment(comment) || null,
        revertedEventId,
      },
      session,
    );
    return { config: describe(updated), changed: true };
  });
}

// The server owns rule ids. A client that sends them back keeps each rule's identity.
const withRuleIds = (rules) => rules.map((rule) => ({ ...rule, id: rule.id ?? randomUUID() }));

/** Full replacement of the editable fields. `salt`, `version` and ids never come from the client. */
export function putConfig({ project, flagKey, environmentKey, actor, body }) {
  const { expectedVersion, comment, ...fields } = body;
  const replacement = { ...fields, rules: withRuleIds(fields.rules) };
  return applyConfigChange({
    projectId: project.id,
    flagKey,
    environmentKey,
    actor,
    expectedVersion,
    comment,
    action: 'config.updated',
    nextState: () => replacement,
  });
}

/** Sets `enabled` to the value asked for, not "flip": a retried request cannot undo itself. */
export function toggleConfig({ project, flagKey, environmentKey, actor, body }) {
  return applyConfigChange({
    projectId: project.id,
    flagKey,
    environmentKey,
    actor,
    expectedVersion: body.expectedVersion,
    comment: body.comment,
    action: 'config.toggled',
    nextState: (current) => ({ ...current, enabled: body.enabled }),
  });
}

/**
 * Restores the state from just before an audit event, as a new versioned and audited change.
 * History is never rewritten and the version only goes up (SPEC section 6).
 */
export async function revertEvent({ project, eventId, actor, body }) {
  const event = await AuditEvent.findOne({ _id: eventId, projectId: project.id }).lean();
  if (!event) throw notFound('Audit event');
  if (!REVERTABLE_ACTIONS.has(event.action) || !event.before) {
    throw new AppError(422, 'NOT_REVERTABLE', 'Only configuration changes can be reverted.', [
      { path: 'eventId', message: 'This event is not a configuration change.' },
    ]);
  }

  return applyConfigChange({
    projectId: project.id,
    flagKey: event.flagKey,
    environmentKey: event.environmentKey,
    actor,
    expectedVersion: body.expectedVersion,
    comment: body.comment,
    action: 'config.reverted',
    nextState: () => structuredClone(event.before),
    revertedEventId: event._id,
  });
}
