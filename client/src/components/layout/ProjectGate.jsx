import { Outlet, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client.js';
import { useProject } from '../../api/projects.js';
import { NotFound } from '../../pages/NotFound.jsx';
import { ErrorState } from '../ErrorState.jsx';
import { Skeleton } from '../ui/index.js';

// 404: not a member (the API never says which). 400: the id in the URL is not even an id.
const isMissing = (error) =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

/** Everything under /projects/:projectId needs the project to exist and be the user's. Checked once, here. */
export function ProjectGate() {
  const { projectId } = useParams();
  const { isPending, error, refetch } = useProject(projectId);

  if (isPending) {
    return (
      <div aria-busy="true" aria-label="Loading project" className="flex flex-col gap-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (isMissing(error)) return <NotFound embedded />;
  if (error)
    return <ErrorState error={error} onRetry={refetch} title="Could not load this project" />;
  return <Outlet />;
}
