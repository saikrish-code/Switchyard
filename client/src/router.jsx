import { createBrowserRouter } from 'react-router-dom';
import { HealthPage } from './pages/HealthPage.jsx';
import { NotFound } from './pages/NotFound.jsx';

export const routes = [
  { path: '/', element: <HealthPage /> },
  { path: '*', element: <NotFound /> },
];

export const router = createBrowserRouter(routes);
