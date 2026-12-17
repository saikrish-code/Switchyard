import { useId } from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';

const SIZES = {
  sm: { track: 'h-4 w-7', thumb: 'size-3', travel: 12 },
  md: { track: 'h-5 w-9', thumb: 'size-4', travel: 16 },
};

/**
 * An on/off control for a setting that applies at once, such as enabling a flag.
 * The state is the thumb's position and aria-checked, never colour alone.
 * Give it a visible `label`, or an `aria-label` when the surrounding text already names it.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  size = 'md',
  disabled = false,
  className,
  ...props
}) {
  const labelId = useId();
  const motionTokens = useMotion();
  const { track, thumb, travel } = SIZES[size];

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={label ? labelId : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange?.(!checked)}
        className={cn(
          'relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5',
          'transition-colors duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-50',
          track,
          checked ? 'bg-on' : 'bg-border-strong',
        )}
        {...props}
      >
        <motion.span
          aria-hidden="true"
          className={cn('block rounded-full bg-white shadow-card', thumb)}
          initial={false}
          animate={{ x: checked ? travel : 0 }}
          transition={motionTokens.spring}
        />
      </button>
      {label && (
        <span id={labelId} className="text-[13px] text-text">
          {label}
        </span>
      )}
    </span>
  );
}
