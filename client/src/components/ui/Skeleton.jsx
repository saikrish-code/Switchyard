import { cn } from '../../lib/cn.js';

/**
 * A placeholder shaped like the content that is loading, with a shimmer (a flat block under reduced
 * motion). Hidden from assistive technology: put aria-busy on the region that is loading instead.
 */
export function Skeleton({ className }) {
  return (
    <div aria-hidden="true" className={cn('skeleton rounded-md', className ?? 'h-4 w-full')} />
  );
}
