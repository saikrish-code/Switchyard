import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AuditEvent } from '../../src/models/AuditEvent.js';
import { Flag } from '../../src/models/Flag.js';
import { Project } from '../../src/models/Project.js';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from '../../src/seed/demoData.js';
import { createTestApp } from '../helpers/app.js';
import { testConfig } from '../helpers/config.js';
import { useTestDb } from '../helpers/db.js';

const connection = useTestDb();
const app = createTestApp({ connection });
const config = testConfig();

describe('seedDemo', () => {
  it('creates the demo project with six flags of different types', async () => {
    const result = await seedDemo({ config });

    expect(result.project.name).toBe('Demo Shop');
    const flags = await Flag.find({ projectId: result.project.id }).lean();
    expect(flags).toHaveLength(6);
    expect(new Set(flags.map((flag) => flag.type))).toEqual(
      new Set(['boolean', 'string', 'number', 'json']),
    );
  });

  it('lets the demo user sign in and see the project through the API', async () => {
    await seedDemo({ config });

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
    const projects = await request(app)
      .get('/api/v1/projects')
      .set('Cookie', login.headers['set-cookie'][0].split(';')[0]);

    expect(login.status).toBe(200);
    expect(projects.body.data.map((project) => project.name)).toEqual(['Demo Shop']);
  });

  it('writes audit history in both environments, including a revert and a flag edit', async () => {
    const { project } = await seedDemo({ config });

    const events = await AuditEvent.find({ projectId: project.id }).lean();
    const environments = new Set(events.map((event) => event.environmentKey));
    expect(environments).toEqual(new Set(['development', 'production', null]));
    expect(events.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        'config.updated',
        'config.toggled',
        'config.reverted',
        'flag.updated',
      ]),
    );
    expect(
      events.filter((event) => event.environmentKey === 'production').every((e) => e.comment),
    ).toBe(true);
  });

  it('serves the seeded flags to an SDK key', async () => {
    const { environments } = await seedDemo({ config });
    const production = environments.find((environment) => environment.key === 'production');

    const res = await request(app)
      .post('/sdk/v1/evaluate')
      .set('Authorization', `Bearer ${production.sdkKey}`)
      .send({
        context: { targetingKey: 'user-vip-1', country: 'US' },
        flagKeys: ['free-shipping-threshold', 'payments-kill-switch'],
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      expect.objectContaining({
        flagKey: 'free-shipping-threshold',
        value: 0,
        reason: 'TARGETING_MATCH',
      }),
      expect.objectContaining({ flagKey: 'payments-kill-switch', value: true }),
    ]);
  });

  it('reports the clean-up candidate as stale', async () => {
    const { project } = await seedDemo({ config });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });

    const res = await request(app)
      .get(`/api/v1/projects/${project.id}/flags?status=stale`)
      .set('Cookie', login.headers['set-cookie'][0].split(';')[0]);

    expect(res.body.data.map((flag) => flag.key)).toEqual(['legacy-search']);
  });

  it('is repeatable: running twice leaves one project and one user', async () => {
    await seedDemo({ config });
    const second = await seedDemo({ config });

    expect(await Project.countDocuments()).toBe(1);
    expect(await Flag.countDocuments()).toBe(6);
    expect(await AuditEvent.countDocuments({ projectId: { $ne: second.project.id } })).toBe(0);
  });

  it('refuses to run in production', async () => {
    const production = testConfig({ NODE_ENV: 'production', BCRYPT_ROUNDS: '10' });

    await expect(seedDemo({ config: production })).rejects.toThrow(/production/);
    expect(await Project.countDocuments()).toBe(0);
  });
});
