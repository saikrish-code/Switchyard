import { isObject, show, showList } from './util.js';

const isString = (value) => typeof value === 'string';
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isScalar = (value) => isString(value) || isNumber(value) || typeof value === 'boolean';

const isListed = (actual, values) => values.some((value) => actual === value);
const anyValue = (check) => (actual, values) => values.some((value) => check(actual, value));

// `attribute` says which attribute types an operator supports, `value` which clause values it
// accepts, `count` how many values it takes. Every `test(actual, values)` returns a boolean.
// There is no regex operator: user-supplied patterns would allow ReDoS (SPEC section 5).
const SCALAR = { attribute: isScalar, value: isScalar, valueType: 'scalar' };
const TEXT = { attribute: isString, value: isString, valueType: 'text' };
const NUMBER = { attribute: isNumber, value: isNumber, valueType: 'number', count: 'one' };

const OPERATORS = Object.freeze({
  equals: { ...SCALAR, count: 'one', test: isListed },
  notEquals: { ...SCALAR, count: 'one', test: (actual, values) => !isListed(actual, values) },
  in: { ...SCALAR, count: 'many', test: isListed },
  notIn: { ...SCALAR, count: 'many', test: (actual, values) => !isListed(actual, values) },
  contains: { ...TEXT, count: 'many', test: anyValue((actual, value) => actual.includes(value)) },
  startsWith: {
    ...TEXT,
    count: 'many',
    test: anyValue((actual, value) => actual.startsWith(value)),
  },
  endsWith: { ...TEXT, count: 'many', test: anyValue((actual, value) => actual.endsWith(value)) },
  gt: { ...NUMBER, test: (actual, [bound]) => actual > bound },
  gte: { ...NUMBER, test: (actual, [bound]) => actual >= bound },
  lt: { ...NUMBER, test: (actual, [bound]) => actual < bound },
  lte: { ...NUMBER, test: (actual, [bound]) => actual <= bound },
});

export const OPERATOR_NAMES = Object.freeze(Object.keys(OPERATORS));

/**
 * What each operator accepts, for code that validates clauses before they are stored, so request
 * validation and evaluation cannot disagree. count: 'one' = exactly one value, 'many' = one or more.
 * valueType: 'scalar' = string, number or boolean; 'text' = string; 'number' = finite number.
 */
export const OPERATOR_SHAPES = Object.freeze(
  Object.fromEntries(
    Object.entries(OPERATORS).map(([name, { count, valueType }]) => [
      name,
      Object.freeze({ count, valueType }),
    ]),
  ),
);

// Describes what is wrong with the clause itself, or returns null. Stored data is never trusted.
function clauseProblem(clause) {
  if (!isObject(clause)) return 'the clause is not an object';
  if (!isString(clause.attribute) || clause.attribute === '')
    return 'the clause has no attribute name';
  if (!Object.hasOwn(OPERATORS, clause.operator))
    return `unknown operator ${show(clause.operator)}`;

  const spec = OPERATORS[clause.operator];
  const { values } = clause;
  if (!Array.isArray(values)) return 'the clause values are not a list';
  if (spec.count === 'one' && values.length !== 1)
    return `${clause.operator} needs exactly one value`;
  if (spec.count === 'many' && values.length === 0)
    return `${clause.operator} needs at least one value`;
  if (!values.every(spec.value)) return `${clause.operator} was given a value of the wrong type`;
  return null;
}

const noMatch = (explanation) => ({
  matched: false,
  explanation: `${explanation}, so the clause does not match`,
});

/**
 * Decides whether one clause matches the context attributes (SPEC section 5, decision D8).
 *
 * Missing attributes and unsupported types never match, whatever `negate` says: "country is not IN"
 * must not silently include users whose country is unknown. Only after both checks does `negate`
 * flip the operator's answer. Never throws; a malformed clause is reported with `invalid: true`.
 *
 * @param {object} clause { attribute, operator, values, negate }
 * @param {Record<string, unknown>} attributes the context
 * @returns {{ matched: boolean, explanation: string, invalid?: true }}
 */
export function matchClause(clause, attributes) {
  const problem = clauseProblem(clause);
  if (problem) return { matched: false, invalid: true, explanation: problem };

  const { attribute: name, operator, values } = clause;
  const spec = OPERATORS[operator];
  const label = `attribute ${show(name)}`;
  // Own properties only, so an attribute called "constructor" is simply missing.
  const actual = Object.hasOwn(attributes, name) ? attributes[name] : undefined;

  if (actual === undefined || actual === null) return noMatch(`${label} is missing`);
  if (!isScalar(actual)) return noMatch(`${label} is not a string, number or boolean`);
  if (!spec.attribute(actual))
    return noMatch(`${operator} does not apply to a ${typeof actual} attribute`);

  const negated = clause.negate === true;
  const matched = spec.test(actual, values) !== negated;
  return {
    matched,
    explanation: `${label} is ${show(actual)}; ${operator} ${showList(values)}${negated ? ' (negated)' : ''}: ${matched ? 'matches' : 'does not match'}`,
  };
}
