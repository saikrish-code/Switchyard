// What each clause operator accepts. This mirrors the server's OPERATOR_SHAPES (the evaluator's table)
// so mistakes show before a request is sent. The server stays the authority: it checks again.
// count: 'one' = exactly one value, 'many' = one or more.
// valueType: 'scalar' = string, number or boolean; 'text' = string; 'number' = finite number.

export const OPERATORS = Object.freeze({
  equals: { label: 'equals', count: 'one', valueType: 'scalar' },
  notEquals: { label: 'does not equal', count: 'one', valueType: 'scalar' },
  in: { label: 'is one of', count: 'many', valueType: 'scalar' },
  notIn: { label: 'is not one of', count: 'many', valueType: 'scalar' },
  contains: { label: 'contains', count: 'many', valueType: 'text' },
  startsWith: { label: 'starts with', count: 'many', valueType: 'text' },
  endsWith: { label: 'ends with', count: 'many', valueType: 'text' },
  gt: { label: 'is greater than', count: 'one', valueType: 'number' },
  gte: { label: 'is at least', count: 'one', valueType: 'number' },
  lt: { label: 'is less than', count: 'one', valueType: 'number' },
  lte: { label: 'is at most', count: 'one', valueType: 'number' },
});

export const OPERATOR_NAMES = Object.keys(OPERATORS);

/** The value types a person may add under an operator. A scalar operator lets them choose. */
export const TYPES_FOR = Object.freeze({
  scalar: ['string', 'number', 'boolean'],
  text: ['string'],
  number: ['number'],
});

export const LIMITS = Object.freeze({
  rules: 50,
  clausesPerRule: 20,
  valuesPerClause: 100,
  textChars: 256,
  attributeChars: 100,
  ruleDescriptionChars: 200,
  targetValuesTotal: 5000,
  commentChars: 500,
  totalWeight: 10000,
});
