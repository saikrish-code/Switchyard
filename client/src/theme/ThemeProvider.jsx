import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'switchyard-theme';
const ThemeContext = createContext(null);

// public/theme-init.js has already set the class before React starts; read it back instead of
// guessing, so the first render always agrees with what is on screen.
const readTheme = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

/** Holds the theme ('dark' or 'light'), applies it to <html> and remembers it. Dark is the default. */
export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage can be blocked (private mode). The theme still works for this visit.
    }
  }, [theme]);

  const toggleTheme = useCallback(
    () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark')),
    [],
  );
  const value = useMemo(
    () => ({ theme, setTheme: setThemeState, toggleTheme }),
    [theme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}
