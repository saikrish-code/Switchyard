import { HttpResponse, http } from 'msw';
import { ENVIRONMENTS, USER, makeProject } from './fixtures.js';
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
    flagListError: null,
    auditError: null,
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
      return envelope({ ...project, role: role ?? project.role, members: [] });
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
      const limit = Number(new URL(request.url).searchParams.get('limit') ?? 20);
      return envelope(state.events.slice(0, limit), {
        nextCursor: state.events.length > limit ? 'next' : null,
      });
    }),
  );

  return { requests, state };
}
