import { useParams } from 'react-router-dom';
import { useProject } from '../api/projects.js';
import { ErrorState } from '../components/ErrorState.jsx';
import { Skeleton } from '../components/ui/index.js';
import { EnvironmentsSection } from '../features/settings/EnvironmentsSection.jsx';
import { MembersSection } from '../features/settings/MembersSection.jsx';
import { RenameProjectForm } from '../features/settings/RenameProjectForm.jsx';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

const Section = ({ title, description, children }) => (
  <section className="flex flex-col gap-3">
    <div className="flex flex-col gap-0.5">
      <h2 className="text-sm font-semibold text-text">{title}</h2>
      {description && <p className="text-[13px] text-muted">{description}</p>}
    </div>
    {children}
  </section>
);

/** Name, environments with their SDK key prefixes, and members. Only owners can change anything here. */
export function ProjectSettingsPage() {
  useDocumentTitle('Settings');
  const { projectId } = useParams();
  const { data: project, isPending, error, refetch } = useProject(projectId);

  if (isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading settings"
        className="mx-auto flex max-w-3xl flex-col gap-4"
      >
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={refetch} title="Could not load settings" />;

  const isOwner = project.role === 'owner';
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight text-text">Settings</h1>
        {!isOwner && (
          <p className="text-[13px] text-muted">
            You have {project.role} access, so this page is read-only. Ask an owner to change it.
          </p>
        )}
      </header>
      <Section title="Project">
        <RenameProjectForm project={project} canEdit={isOwner} />
      </Section>
      <Section
        title="Environments"
        description="Each environment has its own SDK key. Only the start of it is shown: a full key is visible once, when it is created or rotated."
      >
        <EnvironmentsSection projectId={project.id} isOwner={isOwner} />
      </Section>
      <Section title="Members" description="Add someone who already has a Switchyard account.">
        <MembersSection project={project} isOwner={isOwner} />
      </Section>
    </div>
  );
}
