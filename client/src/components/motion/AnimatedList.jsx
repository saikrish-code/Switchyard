import { forwardRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useMotion } from '../../lib/motion.js';

/**
 * A list whose items animate when they are added, removed or reordered: neighbours slide into the
 * space (layout animation) instead of jumping. Give every item a stable `key`, such as the rule id,
 * never the array index, or a reorder will look like an edit.
 */
export function AnimatedList({ as: Tag = 'ul', children, ...props }) {
  return (
    <Tag {...props}>
      <AnimatePresence initial={false} mode="popLayout">
        {children}
      </AnimatePresence>
    </Tag>
  );
}

export const AnimatedListItem = forwardRef(function AnimatedListItem(
  { as = 'li', children, ...props },
  ref,
) {
  const { base } = useMotion();
  const Item = motion[as];

  return (
    <Item
      ref={ref}
      layout
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={base}
      {...props}
    >
      {children}
    </Item>
  );
});
