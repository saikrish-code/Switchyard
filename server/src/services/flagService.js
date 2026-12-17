import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { toConfigState } from '../domain/configState.js';
import { diffStates } from '../domain/diff.js';
import { toFlagState, variationsInUse } from '../domain/flagState.js';
import { computeStaleness } from '../domain/staleness.js';
import { variationValueProblem } from '../domain/variationValue.js';
import { runInTransaction } from '../db/transaction.js';
import { AppError } from '../lib/appError.js';
import { Flag } from '../models/Flag.js';
import { FlagConfig } from '../models/FlagConfig.js';
import { recordAuditEvent } from './auditService.js';
import { findFlag, listEnvironmentDocs } from './lookups.js';
import {
  environmentSummaries,
  serializeConfig,
  serializeFlag,
  serializeFlagDetail,
  serializeFlagSummary,
} from './serializers.js';
import {
  cleanComment,
  flagArchivedError,
  requireComment,
  versionConflict,
} from './writeSupport.js';

const MONGO_DUPLICATE_KEY = 11000;
const NEWEST_FIRST = { createdAt: -1, _id: -1 };

// Boolean flags get these two variations automatically (SPEC section 3).
const BOOLEAN_VARIATIONS = [
  { key: 'true', value: true },
  { key: 'false', value: false },
];

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** SPEC decision D5: boolean flags start off=false and fall through to true, others use their first variation. */
function initialServing(type, variations) {
  if (type === 'boolean') return { offVariation: 'false', fallthrough: { variation: 'true' } };
  return { offVariation: variations[0].key, fallthrough: { variation: variations[0].key } };
}

async function loadConfigsByFlag(flagIds) {
  const configs = await FlagConfig.find({ flagId: { $in: flagIds } }).lean();
  const byFlag = new Map();
  for (const config of configs) {
    const key = String(config.flagId);
    byFlag.set(key, [...(byFlag.get(key) ?? []), config]);
  }
  return byFlag;
}

export async function getFlagDetail(projectId, flagKey, now = new Date()) {
  const flag = await findFlag(projectId, flagKey);
  const [environments, configs] = await Promise.all([
    listEnvironmentDocs(projectId),
    FlagConfig.find({ flagId: flag._id }).lean(),
  ]);
  return serializeFlagDetail(
    flag,
    environmentSummaries(environments, configs),
    computeStaleness(flag, configs, now),
  );
}

/**
 * Creates the flag and one disabled config per environment in one transaction: a flag without a
 * config in every environment cannot be evaluated. Creation is not audited (SPEC section 3).
 */
export async function createFlag({ project, actor, body }) {
  const variations = body.type === 'boolean' ? BOOLEAN_VARIATIONS : body.variations;
  const { offVariation, fallthrough } = initialServing(body.type, variations);
  const now = new Date();

  const { flag, configs, environments } = await runInTransaction(async (session) => {
    const environments = await listEnvironmentDocs(project.id, session);

    let created;
    try {
      [created] = await Flag.create(
        [
          {
            projectId: project.id,
            key: body.key,
            name: body.name,
            description: body.description,
            type: body.type,
            variations,
            tags: body.tags,
            lifecycle: body.lifecycle,
            lastConfigChangeAt: now,
            createdBy: actor.id,
          },
        ],
        { session },
      );
    } catch (err) {
      if (err.code !== MONGO_DUPLICATE_KEY) throw err;
      throw new AppError(
        409,
        'FLAG_KEY_TAKEN',
        'A flag with this key already exists in the project.',
        [{ path: 'key', message: 'Already in use. Archived flags keep their key.' }],
      );
    }

    const configs = await FlagConfig.create(
      environments.map((environment) => ({
        projectId: project.id,
        flagId: created._id,
        environmentId: environment._id,
        enabled: false,
        offVariation,
        targets: [],
        rules: [],
        fallthrough,
        salt: randomBytes(16).toString('hex'),
        updatedBy: actor.id,
      })),
      { session, ordered: true },
    );
    return {
      flag: created.toObject(),
      configs: configs.map((config) => config.toObject()),
      environments,
    };
  });

  const summaries = environmentSummaries(environments, configs);
  return {
    ...serializeFlagDetail(flag, summaries, computeStaleness(flag, configs, now)),
    configs: environments.map((environment, index) =>
      serializeConfig(configs[index], { flagKey: flag.key, environmentKey: environment.key }),
    ),
  };
}

function listFilter(projectId, { status, search, tag }) {
  const filter = { projectId };
  // "stale" is worked out in code, from the active flags (SPEC section 7).
  if (status === 'active' || status === 'stale') filter.archivedAt = null;
  if (status === 'archived') filter.archivedAt = { $ne: null };
  if (tag) filter.tags = tag;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ key: pattern }, { name: pattern }];
  }
  return filter;
}

/** One page of flags with a per-environment summary and staleness, as { items, meta }. */
export async function listFlags({ project, query, now = new Date() }) {
  const filter = listFilter(project.id, query);
  const skip = (query.page - 1) * query.limit;
  const environments = await listEnvironmentDocs(project.id);

  let flags;
  let total;
  let configsByFlag;
  if (query.status === 'stale') {
    const active = await Flag.find(filter).sort(NEWEST_FIRST).lean();
    configsByFlag = await loadConfigsByFlag(active.map((flag) => flag._id));
    const stale = active.filter(
      (flag) => computeStaleness(flag, configsByFlag.get(String(flag._id)) ?? [], now).stale,
    );
    total = stale.length;
    flags = stale.slice(skip, skip + query.limit);
  } else {
    total = await Flag.countDocuments(filter);
    flags = await Flag.find(filter).sort(NEWEST_FIRST).skip(skip).limit(query.limit).lean();
    configsByFlag = await loadConfigsByFlag(flags.map((flag) => flag._id));
  }

  const items = flags.map((flag) => {
    const configs = configsByFlag.get(String(flag._id)) ?? [];
    return serializeFlagSummary(
      flag,
      environmentSummaries(environments, configs),
      computeStaleness(flag, configs, now),
    );
  });
  return { items, meta: { page: query.page, limit: query.limit, total } };
}

// What each flag change writes to the flag document. `archived` is a boolean in the audit state
// and a timestamp in the database.
function flagUpdate(flag, state, now) {
  return {
    name: state.name,
    description: state.description,
    tags: state.tags,
    lifecycle: state.lifecycle,
    variations: state.variations,
    archivedAt: state.archived ? (flag.archivedAt ?? now) : null,
  };
}

/**
 * The one place flag changes are written: PATCH, archive and restore (SPEC section 6, "Flag writes").
 * Checks in the SPEC's order, then a conditional update guarded by the flag's own version, and the
 * audit event, all in one transaction (ADR 002, ADR 003). The callback can run again if MongoDB
 * reports a write conflict, so it only does database work.
 *
 * @param {object} change
 * @param {(state: object) => object} change.nextState builds the new state from the current one
 * @param {(context: { flag: object, state: object, next: object, session: object }) => Promise<void>} [change.check]
 *   extra checks that need the database, run after the comment check and before the version check
 */
function applyFlagChange({
  projectId,
  flagKey,
  actor,
  expectedVersion,
  comment,
  action,
  commentRequired,
  rejectArchived,
  nextState,
  check,
}) {
  return runInTransaction(async (session) => {
    const flag = await findFlag(projectId, flagKey, session);
    if (rejectArchived && flag.archivedAt) throw flagArchivedError();
    if (commentRequired) requireComment(comment);

    const state = toFlagState(flag);
    const next = nextState(state);
    await check?.({ flag, state, next, session });

    if (flag.version !== expectedVersion) throw versionConflict(serializeFlag(flag), 'flag');
    if (isDeepStrictEqual(state, next)) return { changed: false };

    const now = new Date();
    const updated = await Flag.findOneAndUpdate(
      { _id: flag._id, version: expectedVersion },
      { $set: flagUpdate(flag, next, now), $inc: { version: 1 } },
      { returnDocument: 'after', session },
    ).lean();
    // Another writer got in between our read and this write: same answer as the check above.
    if (!updated) {
      throw versionConflict(
        serializeFlag(await Flag.findById(flag._id).session(session).lean()),
        'flag',
      );
    }

    await recordAuditEvent(
      {
        projectId,
        flagId: flag._id,
        flagKey: flag.key,
        actor: { userId: actor.id, email: actor.email },
        action,
        before: state,
        after: next,
        diff: diffStates(state, next),
        versionFrom: flag.version,
        versionTo: updated.version,
        comment: cleanComment(comment) || null,
      },
      session,
    );
    return { changed: true };
  });
}

// Replacing the variation list must not strand a config that still serves a variation we remove.
async function checkVariationChange({ flag, next, session, hasVariationsInBody }) {
  if (!hasVariationsInBody) return;

  if (flag.type === 'boolean') {
    throw new AppError(400, 'VALIDATION_FAILED', 'Boolean variations cannot be changed.', [
      { path: 'variations', message: 'Boolean flags always have true and false.' },
    ]);
  }
  const wrongValues = next.variations.flatMap((variation, index) => {
    const problem = variationValueProblem(flag.type, variation.value);
    return problem ? [{ path: `variations.${index}.value`, message: problem }] : [];
  });
  if (wrongValues.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_FAILED',
      'Variation values do not match the flag type.',
      wrongValues,
    );
  }

  const keptKeys = new Set(next.variations.map((variation) => variation.key));
  const removedKeys = new Set(
    flag.variations.map((variation) => variation.key).filter((key) => !keptKeys.has(key)),
  );
  if (removedKeys.size === 0) return;

  const [environments, configs] = await Promise.all([
    listEnvironmentDocs(flag.projectId, session),
    FlagConfig.find({ flagId: flag._id }).session(session).lean(),
  ]);
  const inUse = variationsInUse(
    removedKeys,
    configs.map((config) => ({
      environmentKey: environments.find(
        (environment) => String(environment._id) === String(config.environmentId),
      ).key,
      state: toConfigState(config),
    })),
  );
  if (inUse.length > 0) {
    throw new AppError(
      409,
      'VARIATION_IN_USE',
      'A removed or renamed variation is still used by a config.',
      inUse,
    );
  }
}

export async function patchFlag({ project, flagKey, actor, body }) {
  const { expectedVersion, comment, ...changes } = body;
  const hasVariationsInBody = changes.variations !== undefined;

  const result = await applyFlagChange({
    projectId: project.id,
    flagKey,
    actor,
    expectedVersion,
    comment,
    action: 'flag.updated',
    // Changing variations can change what production serves, so it needs a reason on record (Q2).
    commentRequired: hasVariationsInBody,
    rejectArchived: true,
    nextState: (state) => ({ ...state, ...changes }),
    check: (context) => checkVariationChange({ ...context, hasVariationsInBody }),
  });
  return { flag: await getFlagDetail(project.id, flagKey), changed: result.changed };
}

function transition(archived, action) {
  return async function change({ project, flagKey, actor, body }) {
    const result = await applyFlagChange({
      projectId: project.id,
      flagKey,
      actor,
      expectedVersion: body.expectedVersion,
      comment: body.comment,
      action,
      commentRequired: true,
      rejectArchived: false,
      nextState: (state) => ({ ...state, archived }),
    });
    return { flag: await getFlagDetail(project.id, flagKey), changed: result.changed };
  };
}

export const archiveFlag = transition(true, 'flag.archived');
export const restoreFlag = transition(false, 'flag.restored');
