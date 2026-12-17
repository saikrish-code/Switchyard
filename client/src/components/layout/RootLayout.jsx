import { Outlet } from 'react-router-dom';
import { ThemeToggle } from '../ui/index.js';
import { PageTransition } from '../motion/PageTransition.jsx';

/** The frame around every route: a thin top bar, and the page with its enter transition. */
export function RootLayout() {
  return (
    <>
      <header className="flex h-12 items-center justify-between border-b border-border bg-surface px-4">
        <span className="text-sm font-semibold tracking-tight text-text">Switchyard</span>
        <ThemeToggle />
      </header>
      <PageTransition>
        <Outlet />
      </PageTransition>
    </>
  );
}
