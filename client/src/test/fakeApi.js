import { HttpResponse, http } from 'msw';
import { ENVIRONMENTS, USER, makeConfig, makeEvent, makeProject } from './fixtures.js';
import { server } from './server.js';

const envelope = (data, meta) => HttpResponse.json(meta === undefined ? { data } : { data, meta });

export const apiError = (status, code, message, details = [], extra = {}) =>
  HttpResponse.json(
    { error: { code, message, details, requestId: 'req-test-1', ...extra } },
    { status },
  );

const matches = (flag, { search, tag }) => {
  const text = `${flag.key} ${flag.name}`.toLowerCase();
  return (!search || text.includes(search.toLowerCase())) && (!tag || flag.tags.includes(tag));
};

// The same filtering the real list does (SPEC section 4), so tests of filters and paging exercise
// real behaviour: the UI sends a query and the fake answers it, not the other way round.
function listFlags(flags, searchParams) {
  const status = searchParams.get('status') ?? 'active';
  const limit = Number(searchParams.get('limit') ?? 20);
  const page = Number(searchParams.get('page') ?? 1);
  const query = { search: searchParams.get('search'), tag: searchParams.get('tag') };

  const visible = flags.filter((flag) => {
    if (!matches(flag, query)) return false;
    if (status === 'archived') return flag.archived;
    if (status === 'stale') return !flag.archived && flag.staleness.stale;
    if (status === 'active') return !flag.archived;
    return true;
  });
  return {
    items: visible.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: visible.length },
  };
}

/**
 * Installs handlers for the endpoints the signed-in app uses, backed by plain arrays the test owns.
 * Returns `requests` (every call, in order, with its query and body) and `state`, which a test can
 * change to model a later API answer. A handler can be replaced afterwards with `server.use(...)`.
 */
export function installApi({
  user = USER,
  projects = [makeProject()],
  flags = [],
  events = [],
  environments = ENVIRONMENTS,
  configs = {},
  members = [{ userId: USER.id, email: USER.email, role: 'owner' }],
  role,
} = {}) {
  // flagListError and auditError: set to a function returning an HttpResponse (a response body can be read once) to make that
  // endpoint fail until it is set back to null.
  const state = {
    user,
    projects,
    flags,
    events,
    environments,
    configs,
    members,
    // Set to an array of playground results to answer the next evaluate calls with it; null derives one per flag.
    evaluation: null,
    flagListError: null,
    auditError: null,
    // Set to a function returning an HttpResponse to make config writes fail until it is set back to null.
    configWriteError: null,
  };
  const requests = [];
  const log = (request, body) => {
    const url = new URL(request.url);
    requests.push({
      method: request.method,
      path: url.pathname.replace('/api/v1', ''),
      query: Object.fromEntries(url.searchParams),
      body,
    });
  };

  const projectOr404 = (id) => state.projects.find((project) => project.id === id);
  const notFound = () => apiError(404, 'NOT_FOUND', 'Project not found.');

  server.use(
    http.get('*/api/v1/auth/me', ({ request }) => {
      log(request);
      return state.user
        ? envelope({ user: state.user })
        : apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    }),
    http.post('*/api/v1/auth/logout', ({ request }) => {
      log(request);
      state.user = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('*/api/v1/projects', ({ request }) => {
      log(request);
      return envelope(state.projects);
    }),
    http.get('*/api/v1/projects/:projectId', ({ request, params }) => {
      log(request);
      const project = projectOr404(params.projectId);
      if (!project) return notFound();
      return envelope({ ...project, role: role ?? project.role, members: state.members });
    }),
    http.get('*/api/v1/projects/:projectId/environments', ({ request, params }) => {
      log(request);
      return projectOr404(params.projectId) ? envelope(state.environments) : notFound();
    }),
    http.get('*/api/v1/projects/:projectId/flags', ({ request, params }) => {
      log(request);
      if (!projectOr404(params.projectId)) return notFound();
      const searchParams = new URL(request.url).searchParams;
      // Only the table's own request (page size 20) fails: the totals read 100 at a time and are unaffected.
      if (state.flagListError && searchParams.get('limit') === '20') return state.flagListError();
      const { items, meta } = listFlags(state.flags, searchParams);
      return envelope(items, meta);
    }),
    http.get('*/api/v1/projects/:projectId/audit', ({ request, params }) => {
      log(request);
      if (!projectOr404(params.projectId)) return notFound();
      if (state.auditError) return state.auditError();
      const searchParams = new URL(request.url).searchParams;
      const limit = Number(searchParams.get('limit') ?? 20);
      const events = state.events.filter(
        (event) =>
          (!searchParams.get('flagKey') || event.flagKey === searchParams.get('flagKey')) &&
          (!searchParams.get('environment') ||
            !event.environmentKey ||
            event.environmentKey === searchParams.get('environment')),
      );
      // The cursor is just an offset here: opaque to the UI, like the real one.
      const start = Number(searchParams.get('cursor') ?? 0);
      const end = start + limit;
      return envelope(events.slice(start, end), {
        nextCursor: events.length > end ? String(end) : null,
      });
    }),
    ...flagHandlers(state, log, projectOr404, notFound),
    ...adminHandlers(state, log, projectOr404, notFound),
  );

  return { requests, state };
}

// ---- one flag: detail, config reads and writes, revert, variations, archive, simulate ----

const SIMULATE_RESULT = {
  sampleSize: 10000,
  results: [
    { variation: 'true', targetPercent: 50, actualPercent: 49.5, count: 4950 },
    { variation: 'false', targetPercent: 50, actualPercent: 50.5, count: 5050 },
  ],
  chiSquare: {
    statistic: 0.5,
    degreesOfFreedom: 1,
    criticalValue: 3.841,
    withinExpected: true,
    reliable: true,
  },
};

// The fake keeps the same promises as the real API that the UI relies on: a stale expectedVersion is
// a 409 carrying the current config, production writes need a comment, each write bumps the version
// and adds an audit event whose diff the History tab shows.
function flagHandlers(state, log, projectOr404, notFound) {
  const flagOr404 = (key) => state.flags.find((flag) => flag.key === key);
  const configFor = (flagKey, environmentKey) => {
    state.configs[flagKey] ??= {};
    state.configs[flagKey][environmentKey] ??= makeConfig(flagKey, environmentKey);
    return state.configs[flagKey][environmentKey];
  };
  const missing = () => apiError(404, 'NOT_FOUND', 'Flag not found.');
  const commentRequired = () =>
    apiError(422, 'COMMENT_REQUIRED', 'A comment is required.', [
      { path: 'comment', message: 'A comment is required for production.' },
    ]);
  const conflict = (config) =>
    apiError(409, 'VERSION_CONFLICT', 'This config changed since you loaded it.', [], {
      current: config,
    });

  const record = (config, action, before, after, extra = {}) => {
    state.events.unshift(
      makeEvent({
        action,
        flagKey: config.flagKey,
        environmentKey: config.environmentKey,
        before,
        after,
        versionFrom: config.version - 1,
        versionTo: config.version,
        diff: Object.keys(after)
          .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
          .map((key) => ({ path: key, before: before[key] ?? null, after: after[key] ?? null })),
        ...extra,
      }),
    );
  };
  const editable = ({ enabled, offVariation, targets, rules, fallthrough }) => ({
    enabled,
    offVariation,
    targets,
    rules,
    fallthrough,
  });

  // Applies a write after the shared checks; `change` returns the fields to merge into the config.
  function write(request, params, body, action, change) {
    log(request, body);
    if (!projectOr404(params.projectId)) return notFound();
    if (!flagOr404(params.flagKey)) return missing();
    if (state.configWriteError) return state.configWriteError();
    const config = configFor(params.flagKey, params.environmentKey);
    if (body.expectedVersion !== config.version) return conflict(config);
    if (params.environmentKey === 'production' && !body.comment) return commentRequired();
    const before = editable(config);
    Object.assign(config, change(body), { version: config.version + 1 });
    record(config, action, before, editable(config), { comment: body.comment ?? null });
    return envelope(config, { changed: true });
  }

  return [
    http.get('*/api/v1/projects/:projectId/flags/:flagKey', ({ request, params }) => {
      log(request);
      if (!projectOr404(params.projectId)) return notFound();
      const flag = flagOr404(params.flagKey);
      if (!flag) return missing();
      return envelope({ ...flag, configs: [] });
    }),
    http.get(
      '*/api/v1/projects/:projectId/flags/:flagKey/configs/:environmentKey',
      ({ request, params }) => {
        log(request);
        if (!flagOr404(params.flagKey)) return missing();
        return envelope(configFor(params.flagKey, params.environmentKey));
      },
    ),
    http.put(
      '*/api/v1/projects/:projectId/flags/:flagKey/configs/:environmentKey',
      async ({ request, params }) =>
        write(request, params, await request.json(), 'config.updated', (body) => editable(body)),
    ),
    http.post(
      '*/api/v1/projects/:projectId/flags/:flagKey/configs/:environmentKey/toggle',
      async ({ request, params }) =>
        write(request, params, await request.json(), 'config.toggled', ({ enabled }) => ({
          enabled,
        })),
    ),
    http.post('*/api/v1/projects/:projectId/audit/:eventId/revert', async ({ request, params }) => {
      const body = await request.json();
      log(request, body);
      const event = state.events.find((candidate) => candidate.id === params.eventId);
      if (!event) return apiError(404, 'NOT_FOUND', 'Event not found.');
      const config = configFor(event.flagKey, event.environmentKey);
      if (body.expectedVersion !== config.version) return conflict(config);
      if (event.environmentKey === 'production' && !body.comment) return commentRequired();
      const before = editable(config);
      Object.assign(config, event.before, { version: config.version + 1 });
      record(config, 'config.reverted', before, editable(config), {
        comment: body.comment ?? null,
        revertedEventId: event.id,
      });
      return envelope(config, { changed: true });
    }),
    http.patch('*/api/v1/projects/:projectId/flags/:flagKey', async ({ request, params }) => {
      const body = await request.json();
      log(request, body);
      const flag = flagOr404(params.flagKey);
      if (!flag) return missing();
      if (state.configWriteError) return state.configWriteError();
      if (body.expectedVersion !== flag.version)
        return apiError(409, 'VERSION_CONFLICT', 'This flag changed since you loaded it.');
      if (body.variations && !body.comment) return commentRequired();
      Object.assign(flag, { ...body, version: flag.version + 1 });
      delete flag.expectedVersion;
      delete flag.comment;
      return envelope(flag);
    }),
    ...['archive', 'restore'].map((action) =>
      http.post(
        `*/api/v1/projects/:projectId/flags/:flagKey/${action}`,
        async ({ request, params }) => {
          const body = await request.json();
          log(request, body);
          const flag = flagOr404(params.flagKey);
          if (!flag) return missing();
          if (!body.comment) return commentRequired();
          flag.archived = action === 'archive';
          flag.version += 1;
          return envelope(flag);
        },
      ),
    ),
    http.post('*/api/v1/projects/:projectId/flags/:flagKey/simulate', async ({ request }) => {
      log(request, await request.clone().json());
      return envelope(SIMULATE_RESULT);
    }),
  ];
}

// ---- playground, project settings, members and SDK keys ----

function adminHandlers(state, log, projectOr404, notFound) {
  const owners = () => state.members.filter((member) => member.role === 'owner');
  const lastOwner = (userId) => owners().length === 1 && owners()[0].userId === userId;
  const lastOwnerError = () =>
    apiError(409, 'LAST_OWNER', 'A project must keep at least one owner.');
  let memberCounter = 0;

  return [
    http.post('*/api/v1/projects/:projectId/playground/evaluate', async ({ request, params }) => {
      const body = await request.json();
      log(request, body);
      if (!projectOr404(params.projectId)) return notFound();
      if (state.evaluation) return envelope(state.evaluation);
      const wanted = body.flagKeys ?? state.flags.map((flag) => flag.key);
      return envelope(
        wanted.map((flagKey) => ({
          flagKey,
          value: true,
          variation: 'true',
          reason: 'DEFAULT',
          trace: [
            `Evaluating flag "${flagKey}".`,
            'The flag is enabled.',
            'No target or rule applies, so the fallthrough is used.',
            'Result: variation "true" (DEFAULT).',
          ],
        })),
      );
    }),
    http.patch('*/api/v1/projects/:projectId', async ({ request, params }) => {
      const body = await request.json();
      log(request, body);
      const project = projectOr404(params.projectId);
      if (!project) return notFound();
      project.name = body.name;
      return envelope(project);
    }),
    http.post('*/api/v1/projects/:projectId/members', async ({ request }) => {
      const body = await request.json();
      log(request, body);
      if (body.email.startsWith('nobody'))
        return apiError(404, 'USER_NOT_FOUND', 'No such user.', [
          { path: 'email', message: 'Not registered.' },
        ]);
      if (state.members.some((member) => member.email === body.email))
        return apiError(409, 'ALREADY_MEMBER', 'Already a member.', [
          { path: 'email', message: 'Already a member.' },
        ]);
      memberCounter += 1;
      const member = { userId: `m${memberCounter}`, email: body.email, role: body.role };
      state.members.push(member);
      return HttpResponse.json({ data: member }, { status: 201 });
    }),
    http.patch('*/api/v1/projects/:projectId/members/:userId', async ({ request, params }) => {
      const body = await request.json();
      log(request, body);
      const member = state.members.find((candidate) => candidate.userId === params.userId);
      if (!member) return apiError(404, 'NOT_FOUND', 'Member not found.');
      if (body.role !== 'owner' && lastOwner(member.userId)) return lastOwnerError();
      member.role = body.role;
      return envelope(member);
    }),
    http.delete('*/api/v1/projects/:projectId/members/:userId', ({ request, params }) => {
      log(request);
      if (lastOwner(params.userId)) return lastOwnerError();
      state.members = state.members.filter((member) => member.userId !== params.userId);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(
      '*/api/v1/projects/:projectId/environments/:envKey/sdk-key/rotate',
      ({ request, params }) => {
        log(request);
        const environment = state.environments.find((candidate) => candidate.key === params.envKey);
        if (!environment) return notFound();
        environment.sdkKeyPrefix = 'sy_new_zz99';
        environment.sdkKeyRotatedAt = new Date().toISOString();
        return envelope({ ...environment, sdkKey: 'sy_new_zz99-THE-WHOLE-NEW-KEY' });
      },
    ),
  ];
}
