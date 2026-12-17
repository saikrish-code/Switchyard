import { AnimatePresence, motion } from 'motion/react';
import { Button } from '../../components/ui/index.js';
import { useMotion } from '../../lib/motion.js';

/**
 * Sticks to the bottom of the screen while there are edits that are not saved, so Review & save is
 * never out of reach however far down the rules go.
 * @param {{ visible: boolean, summary: string, problems: number, onDiscard: () => void, onReview: () => void, disabled?: boolean }} props
 */
export function UnsavedBar({ visible, summary, problems, onDiscard, onReview, disabled = false }) {
  const { base } = useMotion();
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="region"
          aria-label="Unsaved changes"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={base}
          className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 py-3 shadow-lift"
        >
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-text">Unsaved changes</span>
            <span className="text-xs text-muted">{summary}</span>
            {problems > 0 && (
              <span role="alert" className="text-xs text-off-fg">
                {problems} {problems === 1 ? 'problem' : 'problems'} to fix before saving.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={onDiscard} disabled={disabled}>
              Discard
            </Button>
            <Button variant="primary" onClick={onReview} disabled={disabled}>
              Review &amp; save
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
