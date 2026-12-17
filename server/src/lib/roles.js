// Ordered from least to most powerful (SPEC section 9). Position is the rank.
export const ROLES = ['viewer', 'editor', 'owner'];

/** True when `actual` is at least as powerful as `minimum`. Unknown roles never pass. */
export function hasRole(actual, minimum) {
  const rank = ROLES.indexOf(actual);
  return rank !== -1 && rank >= ROLES.indexOf(minimum);
}
