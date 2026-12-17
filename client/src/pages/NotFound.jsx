import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-2 p-6">
      <h1 className="text-2xl font-semibold text-text">Page not found</h1>
      <Link to="/" className="text-accent underline underline-offset-2">
        Back to start
      </Link>
    </main>
  );
}
