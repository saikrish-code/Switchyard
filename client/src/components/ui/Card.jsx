import { motion } from 'motion/react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';

const SURFACE = 'rounded-lg border border-border bg-surface shadow-card';

/**
 * A surface for grouped content. `interactive` adds the hover lift, for a card that is itself a link
 * or button; a plain card never moves. Reduced motion removes the lift and keeps the shadow change.
 */
export function Card({ interactive = false, className, children, ...props }) {
  const { reduced, fast } = useMotion();

  if (!interactive) {
    return (
      <div className={cn(SURFACE, className)} {...props}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={cn(SURFACE, 'transition-shadow duration-200 hover:shadow-lift', className)}
      whileHover={reduced ? undefined : { y: -2 }}
      transition={fast}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function CardHeader({ className, children }) {
  return (
    <div className={cn('flex flex-col gap-0.5 border-b border-border px-4 py-3', className)}>
      {children}
    </div>
  );
}

export function CardTitle({ as: Tag = 'h3', className, children }) {
  return <Tag className={cn('text-sm font-semibold text-text', className)}>{children}</Tag>;
}

export function CardContent({ className, children }) {
  return <div className={cn('px-4 py-3', className)}>{children}</div>;
}
