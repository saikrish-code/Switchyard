import { motion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { useMotion } from '../../lib/motion.js';

/**
 * Fades a page in with a 4px slide up whenever the route's path changes. Query-string changes (the
 * tab in `?tab=`) keep the same path, so switching tabs never replays it. Enter only: waiting for an
 * exit animation would delay every navigation.
 */
export function PageTransition({ children }) {
  const { pathname } = useLocation();
  const { base } = useMotion();

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={base}
    >
      {children}
    </motion.div>
  );
}
