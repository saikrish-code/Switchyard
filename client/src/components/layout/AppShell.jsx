import { Flag, FlaskConical, FolderKanban, LogOut, ScrollText, Settings } from 'lucide-react';
import { NavLink, Outlet, useMatch, useNavigate } from 'react-router-dom';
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
import { useLocation } from 'react-router-dom';

const NAV_LINK =
  'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150';

function SideNav({ projectId }) {
  const link = ({ isActive }) =>
    cn(NAV_LINK, isActive ? 'bg-raised text-text' : 'text-muted hover:bg-raised hover:text-text');

  return (
    <nav aria-label="Main" className="flex gap-1 md:flex-col">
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

  return (
    <div className="flex min-h-screen flex-col">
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
          <span className="text-sm font-semibold tracking-tight text-text">Switchyard</span>
          {projectId && (
            <>
              <EnvSwitcher projectId={projectId} />
              {production && (
                <Badge tone="off" className="font-semibold tracking-wide">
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
        <main className="min-w-0 flex-1 p-4 md:p-6">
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
