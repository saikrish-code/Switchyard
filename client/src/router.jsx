import { createBrowserRouter } from 'react-router-dom';
import { RootLayout } from './components/layout/RootLayout.jsx';
import { HealthPage } from './pages/HealthPage.jsx';
import { NotFound } from './pages/NotFound.jsx';

// The component gallery exists only in development. `import.meta.env.DEV` is replaced by a literal
// at build time, so the whole branch, including the dynamic import, is removed from production.
const devRoutes = import.meta.env.DEV
  ? [
      {
        path: '/dev/ui',
        lazy: async () => ({ Component: (await import('./pages/DevUiPage.jsx')).DevUiPage }),
      },
    ]
  : [];

export const routes = [
  {
    element: <RootLayout />,
    children: [
      { path: '/', element: <HealthPage /> },
      ...devRoutes,
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
