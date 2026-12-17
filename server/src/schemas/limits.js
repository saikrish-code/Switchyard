// Validation limits from SPEC section 8. One place, so a limit changes in one edit.
export const LIMITS = Object.freeze({
  rulesPerConfig: 50,
  clausesPerRule: 20,
  valuesPerClause: 100,
  clauseTextChars: 256,
  attributeNameChars: 100,
  ruleDescriptionChars: 200,
  targetValuesTotal: 5000,
  targetValueChars: 256,
  variationsPerFlag: 20,
  variationsMin: 2,
  variationStringChars: 4096,
  variationJsonBytes: 8192,
  tagsPerFlag: 20,
  flagNameChars: 100,
  flagDescriptionChars: 500,
  commentChars: 500,
  searchChars: 100,
  totalWeight: 10000,
});

export const FLAG_KEY = /^[a-z0-9][a-z0-9._-]{1,63}$/;
export const VARIATION_KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const TAG = /^[a-z0-9][a-z0-9-]{0,31}$/;

// Evaluation and simulation (SPEC section 8).
export const EVALUATION_LIMITS = Object.freeze({
  contextBytes: 8192,
  flagKeysPerRequest: 100,
  simulationSampleMin: 100,
  simulationSampleMax: 50000,
});
