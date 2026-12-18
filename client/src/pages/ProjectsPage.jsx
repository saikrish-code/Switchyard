import { FolderPlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useProjects } from '../api/projects.js';
import { ErrorState } from '../components/ErrorState.jsx';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui/index.js';
import { CreateProjectDialog } from '../features/projects/CreateProjectDialog.jsx';
import { timeAgo } from '../lib/format.js';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

function ProjectList({ projects }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {projects.map((project) => (
        <li key={project.id}>
          <Link to={`/projects/${project.id}`} className="block rounded-lg">
            <Card interactive className="flex flex-col gap-2 p-4">
              <span className="truncate text-sm font-semibold text-text">{project.name}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                <Badge>{project.role}</Badge>
                Created {timeAgo(project.createdAt)}
              </span>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ProjectsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading projects"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {[0, 1, 2].map((n) => (
        <Card key={n} className="flex flex-col gap-3 p-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </Card>
      ))}
    </div>
  );
}

export function ProjectsPage() {
  useDocumentTitle('Projects');
  const { data: projects, isPending, error, refetch } = useProjects();
  const [dialogOpen, setDialogOpen] = useState(false);
  const navigate = useNavigate();

  const newProject = (
    <Button variant="primary" onClick={() => setDialogOpen(true)}>
      <Plus aria-hidden="true" className="size-4" />
      New project
    </Button>
  );

  let body;
  if (isPending) body = <ProjectsSkeleton />;
  else if (error)
    body = <ErrorState error={error} onRetry={refetch} title="Could not load your projects" />;
  else if (projects.length === 0) {
    body = (
      <EmptyState
        icon={FolderPlus}
        title="No projects yet"
        description="Create a project to start defining flags and rolling them out."
        action={newProject}
        as="h2"
      />
    );
  } else body = <ProjectList projects={projects} />;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-text">Projects</h1>
        {projects?.length > 0 && newProject}
      </header>
      {body}
      <CreateProjectDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(project) => navigate(`/projects/${project.id}`)}
      />
    </div>
  );
}
