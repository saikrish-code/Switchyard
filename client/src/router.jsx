import { Navigate, createBrowserRouter } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { ProjectGate } from './components/layout/ProjectGate.jsx';
import { RootLayout } from './components/layout/RootLayout.jsx';
import { AuthLayout } from './features/auth/AuthLayout.jsx';
import { RequireAuth } from './features/auth/RequireAuth.jsx';
import { AuditLogPage } from './pages/AuditLogPage.jsx';
import { FlagDetailPage } from './pages/FlagDetailPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFound } from './pages/NotFound.jsx';
import { PlaygroundPage } from './pages/PlaygroundPage.jsx';
import { ProjectDashboard } from './pages/ProjectDashboard.jsx';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage.jsx';
import { ProjectsPage } from './pages/ProjectsPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';

// The component gallery exists only in development. `import.meta.env.DEV` is replaced by a literal
// at build time, so the whole branch, including the dynamic import, is removed from production.
const devRoutes = import.meta.env.DEV
  ? [
      {
        element: <RootLayout />,
        children: [
          {
            path: '/dev/ui',
            lazy: async () => ({ Component: (await import('./pages/DevUiPage.jsx')).DevUiPage }),
          },
        ],
      },
    ]
  : [];

export const routes = [
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <Navigate to="/projects" replace /> },
          { path: '/projects', element: <ProjectsPage /> },
          {
            path: '/projects/:projectId',
            element: <ProjectGate />,
            children: [
              { index: true, element: <ProjectDashboard /> },
              { path: 'flags/:flagKey', element: <FlagDetailPage /> },
              { path: 'playground', element: <PlaygroundPage /> },
              { path: 'audit', element: <AuditLogPage /> },
              { path: 'settings', element: <ProjectSettingsPage /> },
            ],
          },
        ],
      },
    ],
  },
  ...devRoutes,
  { path: '*', element: <NotFound /> },
];

export const router = createBrowserRouter(routes);
