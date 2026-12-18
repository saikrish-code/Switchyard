import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

/**
 * Unknown routes, and projects the user cannot see: the API answers 404 for both, so the page does
 * not reveal which one it is. `embedded` is for use inside the app shell, which already has a <main>.
 */
export function NotFound({ embedded = false }) {
  useDocumentTitle('Page not found');
  const Wrapper = embedded ? 'div' : 'main';
  return (
    <Wrapper className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-2 p-6">
      <h1 className="text-2xl font-semibold text-text">Page not found</h1>
      <p className="text-[13px] text-muted">It may have moved, or you may not have access to it.</p>
      <Link to="/projects" className="w-fit text-accent underline underline-offset-2">
        Back to your projects
      </Link>
    </Wrapper>
  );
}
