import { useEffect } from 'react';

const SUFFIX = 'Switchyard';

/**
 * Sets the tab title to "Page · Switchyard" while the page is shown. Screen readers announce it on
 * navigation, and it tells browser tabs and history apart. Pass nothing while the name is still loading.
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SUFFIX}` : SUFFIX;
    return () => {
      document.title = SUFFIX;
    };
  }, [title]);
}
