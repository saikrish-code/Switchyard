import { Flag, FlaskConical, FolderKanban, LogOut, ScrollText, Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useAuth, useLogout } from '../../api/auth.js';
import { useProject } from '../../api/projects.js';
import {
  ActiveEnvironmentProvider,
  isProduction,
  useActiveEnvironment,
} from '../../app/ActiveEnvironment.jsx';
import { ProjectSwitcher } from '../../features/projects/ProjectSwitcher.jsx';
import { cn } from '../../lib/cn.js';
import { ErrorBoundary } from '../ErrorBoundary.jsx';
import { PageTransition } from '../motion/PageTransition.jsx';
import { Badge, Button, ThemeToggle, Tooltip } from '../ui/index.js';
import { EnvSwitcher } from './EnvSwitcher.jsx';

const NAV_LINK =
  'flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150';

function SideNav({ projectId }) {
  const link = ({ isActive }) =>
    cn(NAV_LINK, isActive ? 'bg-raised text-text' : 'text-muted hover:bg-raised hover:text-text');

  return (
    <nav
      aria-label="Main"
      className="relative -m-1 flex gap-1 overflow-x-auto p-1 md:flex-col md:overflow-visible"
    >
      <NavLink to="/projects" end className={link}>
        <FolderKanban aria-hidden="true" className="size-4" />
        Projects
      </NavLink>
      {projectId && (
        <>
          <NavLink to={`/projects/${projectId}`} end className={link}>
            <Flag aria-hidden="true" className="size-4" />
            Flags
          </NavLink>
          <NavLink to={`/projects/${projectId}/playground`} className={link}>
            <FlaskConical aria-hidden="true" className="size-4" />
            Playground
          </NavLink>
          <NavLink to={`/projects/${projectId}/audit`} className={link}>
            <ScrollText aria-hidden="true" className="size-4" />
            Audit log
          </NavLink>
          <NavLink to={`/projects/${projectId}/settings`} className={link}>
            <Settings aria-hidden="true" className="size-4" />
            Settings
          </NavLink>
        </>
      )}
    </nav>
  );
}

function UserMenu() {
  const { user } = useAuth();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-48 truncate text-xs text-muted sm:inline" title={user?.email}>
        {user?.email}
      </span>
      <Tooltip content="Sign out">
        <Button
          variant="ghost"
          size="sm"
          aria-label="Sign out"
          loading={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
        >
          <LogOut aria-hidden="true" className="size-4" />
        </Button>
      </Tooltip>
    </div>
  );
}

function Frame() {
  const match = useMatch('/projects/:projectId/*');
  // Only a project that loaded counts: for a missing one the page says so, and the shell should not offer
  // an environment or a Flags link for it. The query is the same one ProjectGate runs, so it costs nothing.
  const urlProjectId = match?.params.projectId;
  const { data: project } = useProject(urlProjectId);
  const projectId = project?.id;
  const { environment } = useActiveEnvironment();
  // Only where an environment is on show: the project list is not about one.
  const production = Boolean(projectId) && isProduction(environment);
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const firstRender = useRef(true);

  // A page change in a single-page app moves nothing for a keyboard or screen-reader user, who would be
  // left on the link they used. Put focus on the page itself, but not on the first load.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-primary-solid focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>
      {/* A strip, not a banner: always visible and never in the way. aria-hidden because the badge says it in words. */}
      {production && (
        <div
          aria-hidden="true"
          data-testid="production-strip"
          className="fixed inset-x-0 top-0 z-40 h-[3px] bg-off"
        />
      )}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
        <div className="flex items-center gap-3">
          {/* Inside a project the env switcher needs the room on a phone; the page title already names the app. */}
          <span
            className={cn(
              'text-sm font-semibold tracking-tight text-text',
              projectId && 'max-sm:hidden',
            )}
          >
            Switchyard
          </span>
          {projectId && (
            <>
              <EnvSwitcher projectId={projectId} />
              {production && (
                <Badge tone="off" className="font-semibold tracking-wide max-sm:sr-only">
                  PRODUCTION
                </Badge>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserMenu />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col gap-3 border-b border-border bg-surface p-3 md:w-56 md:border-r md:border-b-0">
          <ProjectSwitcher projectId={urlProjectId} />
          <SideNav projectId={projectId} />
        </aside>
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 p-4 outline-none md:p-6"
        >
          <ErrorBoundary resetKey={pathname}>
            <PageTransition>
              <Outlet />
            </PageTransition>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

/** The frame around every signed-in page: header, sidebar and the page with its transition. */
export function AppShell() {
  return (
    <ActiveEnvironmentProvider>
      <Frame />
    </ActiveEnvironmentProvider>
  );
}
