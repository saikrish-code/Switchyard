import { toConfigState } from '../domain/configState.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { Environment } from '../models/Environment.js';
import { Flag } from '../models/Flag.js';
import { FlagConfig } from '../models/FlagConfig.js';
import { Project } from '../models/Project.js';
import { User } from '../models/User.js';
import { createAuthService } from '../services/authService.js';
import * as configService from '../services/configService.js';
import * as flagService from '../services/flagService.js';
import { createProject } from '../services/projectService.js';

// Fixed on purpose: a demo you can sign in to without reading a log. They are not secrets, and
// seedDemo() refuses to run in production, so no real deployment ever gets them.
export const DEMO_EMAIL = 'demo@switchyard.dev';
export const DEMO_PASSWORD = 'demo-password-123';
export const DEMO_PROJECT = 'Demo Shop';

const DAY_MS = 24 * 60 * 60 * 1000;

const fixed = (variation) => ({ variation });
const split = (...entries) => ({
  rollout: entries.map(([variation, weight]) => ({ variation, weight })),
});
const clause = (attribute, operator, values) => ({ attribute, operator, values, negate: false });
const rule = (description, clauses, serve) => ({ description, clauses, serve });

// The demo flags. Each is created disabled everywhere (SPEC D5) and then configured below.
const FLAGS = [
  {
    key: 'new-checkout',
    name: 'New checkout flow',
    description: 'One-page checkout, ramped up gradually.',
    type: 'boolean',
    lifecycle: 'release',
    tags: ['checkout', 'frontend'],
  },
  {
    key: 'payments-kill-switch',
    name: 'Payments provider kill switch',
    description: 'Turn off to stop sending charges to the payments provider.',
    type: 'boolean',
    lifecycle: 'kill-switch',
    tags: ['payments', 'ops'],
  },
  {
    key: 'homepage-hero',
    name: 'Homepage hero experiment',
    description: 'Three hero layouts, one third of visitors each.',
    type: 'string',
    lifecycle: 'experiment',
    tags: ['growth', 'frontend'],
    variations: [
      { key: 'control', value: 'classic' },
      { key: 'bold', value: 'bold-photo' },
      { key: 'minimal', value: 'minimal-text' },
    ],
  },
  {
    key: 'free-shipping-threshold',
    name: 'Free shipping threshold',
    description: 'Order value (in dollars) above which shipping is free.',
    type: 'number',
    lifecycle: 'ops',
    tags: ['shipping'],
    variations: [
      { key: 'standard', value: 50 },
      { key: 'promo', value: 30 },
      { key: 'vip', value: 0 },
    ],
  },
  {
    key: 'recommendation-config',
    name: 'Recommendation engine settings',
    description: 'Tuning for the "you may also like" carousel.',
    type: 'json',
    lifecycle: 'release',
    tags: ['search', 'backend'],
    variations: [
      { key: 'v1', value: { model: 'popularity', limit: 8 } },
      { key: 'v2', value: { model: 'collaborative', limit: 12, diversify: true } },
    ],
  },
  {
    key: 'legacy-search',
    name: 'Legacy search backend',
    description: 'Old search path. Fully rolled out long ago: a candidate for clean-up.',
    type: 'boolean',
    lifecycle: 'release',
    tags: ['search'],
  },
];

/** Removes a previous demo project of this user, so seeding twice leaves one project, not two. */
async function removePreviousDemo(user) {
  const projects = await Project.find({ name: DEMO_PROJECT, 'members.userId': user._id }).lean();
  const ids = projects.map((project) => project._id);
  if (ids.length === 0) return;
  await Promise.all(
    [AuditEvent, FlagConfig, Flag, Environment].map((model) =>
      model.deleteMany({ projectId: { $in: ids } }),
    ),
  );
  await Project.deleteMany({ _id: { $in: ids } });
}

async function ensureDemoUser(config) {
  const existing = await User.findOne({ email: DEMO_EMAIL }).lean();
  if (existing) {
    await removePreviousDemo(existing);
    return { id: String(existing._id), email: existing.email };
  }
  return createAuthService({ config }).register({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
}

/**
 * Creates the demo user, a "Demo Shop" project and six flags with varied targeting, then edits them
 * so the audit log has history in both environments. It goes through the real services, so every
 * version and audit event is exactly what the API would have written.
 * @param {{ config: { isProduction: boolean, bcryptRounds: number } }} deps
 */
export async function seedDemo({ config }) {
  if (config.isProduction) throw new Error('Refusing to seed demo data when NODE_ENV=production.');

  const user = await ensureDemoUser(config);
  const { project, environments } = await createProject({ user, name: DEMO_PROJECT });
  const scope = { project: { id: project.id }, actor: user };

  for (const flag of FLAGS) {
    await flagService.createFlag({ ...scope, body: { description: '', tags: [], ...flag } });
  }

  // Applies `changes` on top of the current config, so each step reads like one real edit.
  async function edit(flagKey, environmentKey, changes, comment) {
    const current = await configService.getConfig({
      project: scope.project,
      flagKey,
      environmentKey,
    });
    await configService.putConfig({
      ...scope,
      flagKey,
      environmentKey,
      body: { ...toConfigState(current), ...changes, expectedVersion: current.version, comment },
    });
  }
  const toggle = async (flagKey, environmentKey, enabled, comment) => {
    const { version } = await configService.getConfig({
      project: scope.project,
      flagKey,
      environmentKey,
    });
    await configService.toggleConfig({
      ...scope,
      flagKey,
      environmentKey,
      body: { expectedVersion: version, enabled, comment },
    });
  };

  // new-checkout: tried in development, then ramped 1% -> 5% -> 10% in production.
  await edit('new-checkout', 'development', { enabled: true });
  await edit(
    'new-checkout',
    'production',
    { fallthrough: split(['true', 100], ['false', 9900]) },
    'Start the ramp at 1%.',
  );
  await toggle('new-checkout', 'production', true, 'Enable for the 1% slice.');
  await edit(
    'new-checkout',
    'production',
    { fallthrough: split(['true', 500], ['false', 9500]) },
    'No errors after a day: 5%.',
  );
  await edit(
    'new-checkout',
    'production',
    { fallthrough: split(['true', 1000], ['false', 9000]) },
    'Checkout conversion looks fine: 10%.',
  );
  await flagService.patchFlag({
    ...scope,
    flagKey: 'new-checkout',
    body: { expectedVersion: 1, description: 'One-page checkout. Ramping in production.' },
  });

  // payments-kill-switch: on, switched off during an incident, then back on.
  await toggle('payments-kill-switch', 'development', true);
  await toggle('payments-kill-switch', 'production', true, 'Payments are live.');
  await toggle(
    'payments-kill-switch',
    'production',
    false,
    'Incident: provider timeouts, stop charging.',
  );
  await toggle('payments-kill-switch', 'production', true, 'Provider recovered, charging again.');

  // homepage-hero: three-way split. A dev experiment is tried and reverted.
  const third = split(['control', 3400], ['bold', 3300], ['minimal', 3300]);
  await edit('homepage-hero', 'development', { enabled: true, fallthrough: third });
  await edit('homepage-hero', 'development', {
    fallthrough: split(['control', 5000], ['bold', 5000], ['minimal', 0]),
  });
  const experiment = await AuditEvent.findOne({
    flagKey: 'homepage-hero',
    action: 'config.updated',
  })
    .sort({ _id: -1 })
    .lean();
  const { version: heroVersion } = await configService.getConfig({
    project: scope.project,
    flagKey: 'homepage-hero',
    environmentKey: 'development',
  });
  await configService.revertEvent({
    ...scope,
    eventId: String(experiment._id),
    body: { expectedVersion: heroVersion, comment: 'Back to an even three-way split.' },
  });
  await edit(
    'homepage-hero',
    'production',
    { enabled: true, fallthrough: third },
    'Start the hero experiment.',
  );

  // free-shipping-threshold: a targeted VIP, a country rule, and the standard fallthrough.
  const shipping = {
    enabled: true,
    targets: [{ variation: 'vip', values: ['user-vip-1', 'user-vip-2'] }],
    rules: [rule('Promo countries', [clause('country', 'in', ['IN', 'GB'])], fixed('promo'))],
    fallthrough: fixed('standard'),
  };
  await edit('free-shipping-threshold', 'development', shipping);
  await edit(
    'free-shipping-threshold',
    'production',
    shipping,
    'Launch the promo for India and the UK.',
  );

  // recommendation-config: a rule for paying plans on recent app versions, an 80/20 split for the rest.
  const recommendations = {
    enabled: true,
    rules: [
      rule(
        'Paid plans on app 5 or later',
        [clause('plan', 'in', ['pro', 'enterprise']), clause('appVersion', 'gte', [5])],
        fixed('v2'),
      ),
    ],
    fallthrough: split(['v1', 8000], ['v2', 2000]),
  };
  await edit('recommendation-config', 'development', recommendations);
  await edit(
    'recommendation-config',
    'production',
    recommendations,
    'Roll out the new model to paid plans.',
  );

  // legacy-search: on everywhere, untouched for 60 days, past a release flag's 40-day lifetime.
  await toggle('legacy-search', 'development', true);
  await toggle('legacy-search', 'production', true, 'Fully rolled out.');
  const longAgo = new Date(Date.now() - 60 * DAY_MS);
  await Flag.updateOne(
    { projectId: project.id, key: 'legacy-search' },
    { $set: { lastConfigChangeAt: longAgo } },
  );

  return {
    user,
    password: DEMO_PASSWORD,
    project,
    environments,
    flagKeys: FLAGS.map((f) => f.key),
  };
}
