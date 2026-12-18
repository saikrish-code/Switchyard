import { describe, expect, it } from 'vitest';
import { PRESETS, readContext, toText } from './context.js';

describe('readContext', () => {
  it('accepts a flat object', () => {
    expect(readContext('{"targetingKey":"u1","age":31,"beta":true,"x":null}')).toEqual({
      context: { targetingKey: 'u1', age: 31, beta: true, x: null },
    });
  });

  it('explains broken JSON, empty text and non-objects', () => {
    expect(readContext('{oops').problem).toMatch(/Not valid JSON/);
    expect(readContext('  ').problem).toMatch(/Enter a JSON object/);
    expect(readContext('[1]').problem).toMatch(/must be a JSON object/);
    expect(readContext('5').problem).toMatch(/must be a JSON object/);
    expect(readContext('null').problem).toMatch(/must be a JSON object/);
  });

  it('rejects nested values and names the attribute', () => {
    expect(readContext('{"a":{"b":1}}').problem).toMatch(
      /"a" must be a string, number, boolean or null/,
    );
    expect(readContext('{"a":[1]}').problem).toMatch(/"a"/);
  });

  it('rejects a context over 8192 bytes', () => {
    expect(readContext(JSON.stringify({ big: 'x'.repeat(9000) })).problem).toMatch(/8192 bytes/);
  });

  it('allows a targetingKey that is not a string, so the trace can show it is ignored', () => {
    expect(readContext('{"targetingKey":42}')).toEqual({ context: { targetingKey: 42 } });
  });
});

describe('presets', () => {
  it('are all valid contexts, and the anonymous one has no targetingKey', () => {
    for (const preset of PRESETS)
      expect(readContext(toText(preset.context)).context).toEqual(preset.context);
    expect(PRESETS.find((preset) => preset.id === 'anonymous').context).not.toHaveProperty(
      'targetingKey',
    );
  });
});
