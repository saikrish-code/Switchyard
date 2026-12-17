// How long each kind of flag is expected to live (SPEC section 3). Derived, never stored,
// so a flag's lifecycle and its expected lifetime cannot drift apart.
export const LIFECYCLES = ['release', 'experiment', 'ops', 'kill-switch'];

const EXPECTED_LIFETIME_DAYS = Object.freeze({
  release: 40,
  experiment: 90,
  ops: 7,
  'kill-switch': null, // permanent
});

/** @returns {number | null} null means the flag is meant to live forever */
export const expectedLifetimeDays = (lifecycle) => EXPECTED_LIFETIME_DAYS[lifecycle] ?? null;
