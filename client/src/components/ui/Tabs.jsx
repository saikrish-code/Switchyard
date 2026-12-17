import { createContext, useCallback, useContext, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';

const TabsContext = createContext(null);

function useTabs() {
  const context = useContext(TabsContext);
  if (!context) throw new Error('Tab components must be used inside <Tabs>');
  return context;
}

/**
 * Tabs follow the WAI-ARIA pattern: one tab is in the tab order, the arrow keys, Home and End move
 * between tabs, and a tab is activated as soon as it takes focus. Controlled with `value` and
 * `onValueChange` (so the active tab can live in the URL), or uncontrolled with `defaultValue`.
 */
export function Tabs({ value, defaultValue, onValueChange, className, children }) {
  const [inner, setInner] = useState(defaultValue);
  const baseId = useId();
  const current = value ?? inner;

  const select = useCallback(
    (next) => {
      if (value === undefined) setInner(next);
      onValueChange?.(next);
    },
    [value, onValueChange],
  );

  return (
    <TabsContext.Provider value={{ current, select, baseId }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

const KEY_TARGET = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

export function TabList({ 'aria-label': ariaLabel, className, children }) {
  const list = useRef(null);

  function onKeyDown(event) {
    const target = KEY_TARGET[event.key];
    if (!target) return;
    const tabs = [...list.current.querySelectorAll('[role="tab"]:not(:disabled)')];
    const index = tabs.indexOf(document.activeElement);
    if (index === -1) return;

    event.preventDefault();
    const next = tabs[target(index, tabs.length)];
    next.focus();
    next.click();
  }

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('flex gap-1 border-b border-border', className)}
    >
      {children}
    </div>
  );
}

export function Tab({ value, disabled = false, className, children }) {
  const { current, select, baseId } = useTabs();
  const { base } = useMotion();
  const selected = current === value;

  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={selected}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      onClick={() => select(value)}
      className={cn(
        'relative -mb-px px-3 py-2 text-[13px] font-medium transition-colors duration-150',
        'disabled:pointer-events-none disabled:opacity-50',
        selected ? 'text-text' : 'text-muted hover:text-text',
        className,
      )}
    >
      {children}
      {selected && (
        <motion.span
          layoutId={`${baseId}-indicator`}
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary"
          transition={base}
        />
      )}
    </button>
  );
}

/** Only the active panel's content is mounted; the others stay in the DOM, hidden, so aria-controls resolves. */
export function TabPanel({ value, className, children }) {
  const { current, baseId } = useTabs();
  const selected = current === value;

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      hidden={!selected}
      tabIndex={0}
      className={className}
    >
      {selected && children}
    </div>
  );
}
