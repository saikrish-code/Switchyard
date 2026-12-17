import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const STORAGE_KEY = 'switchyard-env';
const DEFAULT_ENVIRONMENT = 'development';

const ActiveEnvironmentContext = createContext(null);

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_ENVIRONMENT;
  } catch {
    return DEFAULT_ENVIRONMENT; // storage can be blocked; the choice then lasts until reload
  }
}

/**
 * Which environment the person is looking at. It is a preference about the view, not server data,
 * so it lives here and in localStorage, not in the query cache. Production is only ever chosen on
 * purpose: the default is development.
 */
export function ActiveEnvironmentProvider({ children }) {
  const [environment, setStored] = useState(readStored);

  const setEnvironment = useCallback((key) => {
    setStored(key);
    try {
      localStorage.setItem(STORAGE_KEY, key);
    } catch {
      // Not persisted. Not worth telling the user about.
    }
  }, []);

  const value = useMemo(() => ({ environment, setEnvironment }), [environment, setEnvironment]);
  return (
    <ActiveEnvironmentContext.Provider value={value}>{children}</ActiveEnvironmentContext.Provider>
  );
}

export function useActiveEnvironment() {
  const value = useContext(ActiveEnvironmentContext);
  if (!value)
    throw new Error('useActiveEnvironment must be used inside <ActiveEnvironmentProvider>');
  return value;
}

export const isProduction = (environmentKey) => environmentKey === 'production';
