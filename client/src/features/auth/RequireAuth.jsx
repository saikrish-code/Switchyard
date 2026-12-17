import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../api/auth.js';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Skeleton } from '../../components/ui/index.js';

/** Everything under it needs a session. Signed out visitors go to /login and come back to this page after. */
export function RequireAuth() {
  const { isLoading, isAuthenticated, error, refetch } = useAuth();
  const { pathname, search } = useLocation();

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading"
        className="flex min-h-screen items-center justify-center"
      >
        <Skeleton className="h-6 w-40" />
      </div>
    );
  }
  // Could not even ask (the API is down). Signing out would be wrong: the session may be fine.
  if (error) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center p-6">
        <ErrorState error={error} onRetry={refetch} title="Could not check your session" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  }
  return <Outlet />;
}
