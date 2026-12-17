import { useEffect, useRef } from 'react';

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function isTyping(target) {
  return target instanceof HTMLElement && (TYPING.has(target.tagName) || target.isContentEditable);
}

/**
 * Single-key shortcuts, like "/" for search. They never fire while someone is typing in a field, with
 * Ctrl, Alt or Meta held (those belong to the browser), or while a dialog is open.
 * @param {Record<string, (event: KeyboardEvent) => void>} handlers keyed by `event.key`
 */
export function useHotkeys(handlers) {
  // Always the latest handlers, without re-adding the listener on every render.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    function onKeyDown(event) {
      const handler = latest.current[event.key];
      if (!handler || event.defaultPrevented) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (isTyping(event.target) || document.querySelector('[role="dialog"]')) return;

      event.preventDefault();
      handler(event);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
