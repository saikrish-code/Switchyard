import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useMotion } from '../../lib/motion.js';

const StaggerContext = createContext(null);

const STEP = 0.03; // seconds between rows
const MAX_STAGGERED = 12; // later rows share the last delay, so a long table never feels slow

/**
 * Wraps the rows of a table or list. Rows that mount first (the first load of data) fade and slide
 * in one after another. Rows that arrive later (the next page, a refetch, a new item) appear
 * without animation, so the list does not replay while it is being used.
 * Skeleton rows are not StaggerRows, so they do not count as the first load.
 */
export function StaggerGroup({ as: Tag = 'tbody', children, ...props }) {
  const [played, setPlayed] = useState(false);
  const markPlayed = useCallback(() => setPlayed(true), []);
  const value = useMemo(() => ({ played, markPlayed }), [played, markPlayed]);

  return (
    <StaggerContext.Provider value={value}>
      <Tag {...props}>{children}</Tag>
    </StaggerContext.Provider>
  );
}

export function StaggerRow({ as = 'tr', index = 0, children, ...props }) {
  const group = useContext(StaggerContext);
  if (!group) throw new Error('StaggerRow must be inside <StaggerGroup>');
  const { base, reduced } = useMotion();
  const Row = motion[as];
  // Fixed on the first render: every row of the first batch sees "not played yet", because the group
  // only learns about it in an effect, after they have all rendered. Rows added later see "played".
  const [enter] = useState(!group.played);
  const { markPlayed } = group;

  useEffect(markPlayed, [markPlayed]);

  return (
    <Row
      initial={enter ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...base, delay: reduced ? 0 : Math.min(index, MAX_STAGGERED) * STEP }}
      {...props}
    >
      {children}
    </Row>
  );
}
