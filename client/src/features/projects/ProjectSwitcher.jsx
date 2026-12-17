import { useNavigate } from 'react-router-dom';
import { useProjects } from '../../api/projects.js';
import { Select } from '../../components/ui/index.js';

const ALL = '';

/** Jumps between projects. "All projects" goes to the list, where a new one can be created. */
export function ProjectSwitcher({ projectId, className }) {
  const { data: projects = [], isPending } = useProjects();
  const navigate = useNavigate();

  return (
    <Select
      aria-label="Project"
      wrapperClassName={className}
      disabled={isPending}
      value={projects.some((project) => project.id === projectId) ? projectId : ALL}
      onChange={(event) =>
        navigate(event.target.value === ALL ? '/projects' : `/projects/${event.target.value}`)
      }
    >
      <option value={ALL}>{projectId && isPending ? 'Loading…' : 'All projects'}</option>
      {projects.map((project) => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
    </Select>
  );
}
