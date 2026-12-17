/** The sentence fragment after the actor's name: "turned on", "edited", and so on. */
export function describeAction(event) {
  switch (event.action) {
    case 'config.toggled':
      return event.after?.enabled ? 'turned on' : 'turned off';
    case 'config.updated':
      return 'changed targeting for';
    case 'config.reverted':
      return 'reverted';
    case 'flag.created':
      return 'created';
    case 'flag.updated':
      return 'edited';
    case 'flag.archived':
      return 'archived';
    case 'flag.restored':
      return 'restored';
    case 'environment.sdk_key_rotated':
      return 'rotated the SDK key for';
    default:
      return event.action;
  }
}

/** "ana" from "ana@example.com": the full address is on hover, the feed stays short. */
export const shortActor = (email) => email.split('@')[0];

/** The same, for a list that is already about one flag, so the flag's key is left out. */
export function describeHistoryAction(event) {
  switch (event.action) {
    case 'config.toggled':
      return event.after?.enabled ? 'turned the flag on' : 'turned the flag off';
    case 'config.updated':
      return 'changed the targeting';
    case 'config.reverted':
      return 'reverted an earlier change';
    case 'flag.updated':
      return 'edited the flag';
    case 'flag.archived':
      return 'archived the flag';
    case 'flag.restored':
      return 'restored the flag';
    default:
      return event.action;
  }
}

/** Only changes to a config can be undone. Archiving is undone with restore (SPEC section 6). */
export const REVERTABLE_ACTIONS = new Set(['config.updated', 'config.toggled', 'config.reverted']);
