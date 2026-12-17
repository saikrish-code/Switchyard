import { describe, expect, it } from 'vitest';
import { parseValue, valueProblem, valueToText } from './variationValues.js';

describe('variation values', () => {
  it('accepts numbers and rejects text for a number flag', () => {
    expect(valueProblem('number', '12.5')).toBeNull();
    expect(valueProblem('number', 'twelve')).toBe('Enter a number.');
    expect(valueProblem('number', '')).toBe('Enter a number.');
  });

  it('requires a JSON object or array for a json flag', () => {
    expect(valueProblem('json', '{"a":1}')).toBeNull();
    expect(valueProblem('json', '5')).toBe('Must be a JSON object or array.');
    expect(valueProblem('json', '{oops')).toBe('Not valid JSON.');
  });

  it('limits string length', () => {
    expect(valueProblem('string', 'x'.repeat(4097))).toMatch(/at most 4096/);
  });

  it('parses text into the stored value and back', () => {
    expect(parseValue('number', '3')).toBe(3);
    expect(parseValue('json', '{"a":1}')).toEqual({ a: 1 });
    expect(parseValue('string', 'hi')).toBe('hi');
    expect(valueToText('json', { a: 1 })).toBe('{"a":1}');
    expect(valueToText('number', 3)).toBe('3');
  });
});
