import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { AppProviders } from './app/AppProviders.jsx';
import { configureApi } from './api/client.js';
import { ServerWakeNotice } from './components/ServerWakeNotice.jsx';
import { keys } from './api/queryKeys.js';
import { router } from './router.jsx';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

// A 401 means the session ended. Marking nobody signed in makes RequireAuth send the user to /login
// with this page as ?next, without a reload, so nothing typed elsewhere on the page is lost.
configureApi({ onUnauthorized: () => queryClient.setQueryData(keys.me, null) });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppProviders>
      <QueryClientProvider client={queryClient}>
        <ServerWakeNotice />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AppProviders>
  </StrictMode>,
);
