import { Navigate, Outlet, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../api/auth.js';
import { PageTransition } from '../../components/motion/PageTransition.jsx';
import { Card, CardContent, Skeleton, ThemeToggle } from '../../components/ui/index.js';
import { safeNext } from '../../lib/forms.js';
import { BrandPanel } from './BrandPanel.jsx';

/**
 * The frame for sign in and sign up. A signed-in visitor is sent on to where they were going, which
 * is also what happens right after a successful login: the session appears and this redirects.
 */
export function AuthLayout() {
  const { isLoading, isAuthenticated } = useAuth();
  const [params] = useSearchParams();

  if (isAuthenticated) return <Navigate to={safeNext(params.get('next'))} replace />;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2">
      <BrandPanel />
      <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
        <div className="absolute top-3 right-4">
          <ThemeToggle />
        </div>
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h1 className="text-center text-lg font-semibold tracking-tight text-text lg:sr-only">
            Switchyard
          </h1>
          <PageTransition>
            {isLoading ? (
              <Card aria-busy="true">
                <CardContent className="flex flex-col gap-3 py-6">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-24" />
                </CardContent>
              </Card>
            ) : (
              <Outlet />
            )}
          </PageTransition>
        </div>
      </div>
    </div>
  );
}
