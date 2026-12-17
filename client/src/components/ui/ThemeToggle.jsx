import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Button } from './Button.jsx';
import { Tooltip } from './Tooltip.jsx';

/** Switches between the dark theme (the default) and the light one. */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const Icon = theme === 'dark' ? Sun : Moon;

  return (
    <Tooltip content={`Switch to ${next} theme`}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Switch to ${next} theme`}
        onClick={toggleTheme}
      >
        <Icon aria-hidden="true" className="size-4" />
      </Button>
    </Tooltip>
  );
}
