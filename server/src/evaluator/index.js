// The evaluator's public surface. Outside code imports from here, never from the individual files.
export { evaluate } from './evaluate.js';
export { bucket, fnv1a32, pickRolloutEntry, rolloutProblem, TOTAL_WEIGHT } from './bucketing.js';
export { matchClause, OPERATOR_NAMES, OPERATOR_SHAPES } from './operators.js';
export { ERROR_CODE, REASON } from './reasons.js';
