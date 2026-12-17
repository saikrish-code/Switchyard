import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Flag } from '../../src/models/Flag.js';
import { assessFlags } from '../../src/services/stalenessService.js';
import { getFlagDetail, listFlags } from '../../src/services/flagService.js';
import { createTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { configUrl, createFlagAs, flagsUrl, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
const app = createTestApp({ connection });

const DAY = 24 * 60 * 60 * 1000;
const api = (method, user, path) => request(app)[method](path).set('Cookie', user.cookie);

// Dates are injected, never faked: the service takes `now`, so these tests control the clock exactly.
async function setup() {
  const { owner, project } = await setupProject(app);
  const keys = { release: 'rel', experiment: 'exp', ops: 'ops1', 'kill-switch': 'kill' };
  for (const [lifecycle, key] of Object.entries(keys)) {
    await createFlagAs(app, owner, project.id, { key, name: key, lifecycle });
  }
  // The flags are made a few milliseconds apart. Counting from the latest change keeps day-boundary
  // tests exact: every flag has gone at least that long without a change.
  const changes = (await Flag.find({ projectId: project.id }).lean()).map((flag) =>
    flag.lastConfigChangeAt.getTime(),
  );
  const created = new Date(Math.max(...changes));
  return { owner, project, created };
}

const staleAt = async (project, now, query = {}) => {
  const { items, meta } = await listFlags({
    project: { id: project.id },
    query: { status: 'stale', page: 1, limit: 20, ...query },
    now,
  });
  return { keys: items.map((item) => item.key).sort(), items, meta };
};
const after = (created, days) => new Date(created.getTime() + days * DAY);

describe('stale flags in the flag list', () => {
  it('lists nothing while every flag is new', async () => {
    const { project, created } = await setup();

    expect((await staleAt(project, after(created, 1))).keys).toEqual([]);
  });

  it('marks an ops flag stale only after more than 7 days', async () => {
    const { project } = await setup();
    const { lastConfigChangeAt } = await Flag.findOne({ key: 'ops1' }).lean();

    expect((await staleAt(project, after(lastConfigChangeAt, 7))).keys).toEqual([]);
    const result = await staleAt(project, after(lastConfigChangeAt, 7.01));

    expect(result.keys).toEqual(['ops1']);
    expect(result.items[0].staleness).toEqual({ stale: true, reasons: ['LIFETIME_EXCEEDED'] });
  });

  it('adds SINGLE_VARIATION at 14 days: every environment still serves its off variation', async () => {
    const { project, created } = await setup();

    const result = await staleAt(project, after(created, 14));

    expect(result.keys).toEqual(['exp', 'ops1', 'rel']);
    const byKey = Object.fromEntries(
      result.items.map((item) => [item.key, item.staleness.reasons]),
    );
    expect(byKey).toEqual({
      exp: ['SINGLE_VARIATION'],
      ops1: ['LIFETIME_EXCEEDED', 'SINGLE_VARIATION'],
      rel: ['SINGLE_VARIATION'],
    });
  });

  it('never lists a kill switch, however old', async () => {
    const { project, created } = await setup();

    expect((await staleAt(project, after(created, 2000))).keys).not.toContain('kill');
  });

  it('adds the lifetime reason for a release flag after 40 days and an experiment after 90', async () => {
    const { project, created } = await setup();

    const at41 = await staleAt(project, after(created, 41));
    const at91 = await staleAt(project, after(created, 91));

    expect(at41.items.find((item) => item.key === 'rel').staleness.reasons).toContain(
      'LIFETIME_EXCEEDED',
    );
    expect(at41.items.find((item) => item.key === 'exp').staleness.reasons).not.toContain(
      'LIFETIME_EXCEEDED',
    );
    expect(at91.items.find((item) => item.key === 'exp').staleness.reasons).toContain(
      'LIFETIME_EXCEEDED',
    );
  });

  it('does not list a flag that is doing something: different variations in different environments', async () => {
    const { owner, project, created } = await setup();
    await api('post', owner, `${configUrl(project.id, 'rel', 'development')}/toggle`).send({
      expectedVersion: 1,
      enabled: true,
    });
    // The toggle is a config change, so also pretend it happened at creation time.
    await Flag.updateOne({ key: 'rel' }, { lastConfigChangeAt: created });

    const result = await staleAt(project, after(created, 20));

    expect(result.keys).toEqual(['exp', 'ops1']);
  });

  it('resets the clock when a config changes', async () => {
    const { owner, project, created } = await setup();
    await Flag.updateOne({ key: 'rel' }, { lastConfigChangeAt: after(created, -50) });
    const before = await staleAt(project, created);
    await api('post', owner, `${configUrl(project.id, 'rel', 'development')}/toggle`).send({
      expectedVersion: 1,
      enabled: true,
    });

    const afterChange = await staleAt(project, new Date());

    expect(before.keys).toContain('rel');
    expect(afterChange.keys).not.toContain('rel');
  });

  it('never lists an archived flag', async () => {
    const { owner, project, created } = await setup();
    await api('post', owner, `${flagsUrl(project.id)}/ops1/archive`).send({
      expectedVersion: 1,
      comment: 'x',
    });

    expect((await staleAt(project, after(created, 500))).keys).not.toContain('ops1');
  });

  it('paginates the stale list and reports the stale total', async () => {
    const { project, created } = await setup();
    const now = after(created, 100);

    const first = await staleAt(project, now, { limit: 2 });
    const second = await staleAt(project, now, { limit: 2, page: 2 });

    expect(first.meta).toEqual({ page: 1, limit: 2, total: 3 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map((item) => item.key))).toEqual(
      new Set(['rel', 'exp', 'ops1']),
    );
  });

  it('reports staleness on active and detail views too, not only the stale filter', async () => {
    const { project, created } = await setup();
    const now = after(created, 8);

    const { items } = await listFlags({
      project: { id: project.id },
      query: { status: 'active', page: 1, limit: 20 },
      now,
    });
    const detail = await getFlagDetail(project.id, 'ops1', now);

    expect(items.find((item) => item.key === 'ops1').staleness.stale).toBe(true);
    expect(items.find((item) => item.key === 'rel').staleness.stale).toBe(false);
    expect(detail.staleness).toEqual({ stale: true, reasons: ['LIFETIME_EXCEEDED'] });
  });
});

describe('assessFlags', () => {
  it('returns each flag with its configs and staleness, in the order given', async () => {
    const { project, created } = await setup();
    const flags = await Flag.find({ projectId: project.id }).sort({ key: -1 }).lean();

    const assessed = await assessFlags(flags, after(created, 8));

    expect(assessed.map(({ flag }) => flag.key)).toEqual(flags.map((flag) => flag.key));
    expect(assessed.every(({ configs }) => configs.length === 2)).toBe(true);
    expect(assessed.find(({ flag }) => flag.key === 'ops1').staleness.stale).toBe(true);
  });

  it('copes with no flags and with a flag that has no configs', async () => {
    const { project, created } = await setup();
    const [flag] = await Flag.find({ projectId: project.id, key: 'rel' }).lean();

    expect(await assessFlags([], created)).toEqual([]);
    const [only] = await assessFlags([{ ...flag, _id: project.id }], after(created, 100));

    expect(only.configs).toEqual([]);
  });
});
