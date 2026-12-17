import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';

const ToastContext = createContext(null);

const TONES = {
  success: { Icon: CheckCircle2, className: 'text-on-fg', duration: 5000 },
  info: { Icon: Info, className: 'text-accent', duration: 5000 },
  error: { Icon: AlertCircle, className: 'text-off-fg', duration: 8000 },
};

function ToastItem({ toast, onDismiss }) {
  const { Icon, className } = TONES[toast.tone];
  const { base } = useMotion();
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration);
  const startedAt = useRef(0);

  // Auto-dismiss, paused while the pointer or keyboard focus is on the toast so it can be read.
  useEffect(() => {
    if (paused || !Number.isFinite(remaining.current)) return undefined;
    startedAt.current = Date.now();
    const timer = setTimeout(onDismiss, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [paused, onDismiss]);

  return (
    <motion.li
      layout
      role={toast.tone === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 32 }}
      transition={base}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex items-start gap-3 rounded-lg border border-border-strong bg-surface p-3 shadow-lift"
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', className)} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-[13px] font-medium text-text">{toast.title}</p>
        {toast.description && <p className="text-xs break-words text-muted">{toast.description}</p>}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="-mt-0.5 -mr-1 rounded p-1 text-muted transition-colors hover:bg-raised hover:text-text"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </motion.li>
  );
}

/**
 * Mount once, near the root. Toasts are for the outcome of something the user just did (saved,
 * failed), never for what they must act on: they disappear. Errors last longer and are announced
 * assertively; the rest are announced politely.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const toast = useCallback(({ tone = 'info', title, description, duration }) => {
    const id = (nextId.current += 1);
    const entry = { id, tone, title, description, duration: duration ?? TONES[tone].duration };
    setToasts((all) => [...all, entry]);
    return id;
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <ol
          aria-label="Notifications"
          className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2"
        >
          <AnimatePresence initial={false}>
            {toasts.map((item) => (
              <ToastItem key={item.id} toast={item} onDismiss={() => dismiss(item.id)} />
            ))}
          </AnimatePresence>
        </ol>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

/** @returns {{ toast: (options: { tone?: 'success' | 'info' | 'error', title: string, description?: string, duration?: number }) => number, dismiss: (id: number) => void }} */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
