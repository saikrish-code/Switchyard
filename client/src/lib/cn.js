/** Joins class names, skipping anything falsy: cn('a', cond && 'b') */
export function cn(...parts) {
  return parts.filter(Boolean).join(' ');
}
