import { ToastProvider } from '../components/ui/index.js';
import { MotionProvider } from '../theme/MotionProvider.jsx';
import { ThemeProvider } from '../theme/ThemeProvider.jsx';

/** Everything the UI primitives need from above them. Data providers (query, router) are separate. */
export function AppProviders({ children }) {
  return (
    <ThemeProvider>
      <MotionProvider>
        <ToastProvider>{children}</ToastProvider>
      </MotionProvider>
    </ThemeProvider>
  );
}
