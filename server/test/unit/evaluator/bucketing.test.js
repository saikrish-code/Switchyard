import { describe, expect, it } from 'vitest';
import {
  bucket,
  fnv1a32,
  pickRolloutEntry,
  rolloutProblem,
  TOTAL_WEIGHT,
} from '../../../src/evaluator/index.js';
import { seededRandom } from './fixtures.js';

// An independent implementation using BigInt arithmetic, so a bug in the hand-written version
// (for example a precision loss in the multiply) cannot also be in the reference.
function referenceFnv1a32Bytes(bytes) {
  let hash = 0x811c9dc5n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x01000193n) & 0xffffffffn;
  }
  return Number(hash);
}

const referenceFnv1a32 = (text) => referenceFnv1a32Bytes(Buffer.from(text, 'utf8'));

describe('fnv1a32', () => {
  it.each([
    ['', 0x811c9dc5], // the offset basis: no bytes, no change
    ['a', 0xe40c292c],
    ['b', 0xe70c2de5],
    ['foobar', 0xbf9cf968],
    ['hello', 0x4f9f2cab],
  ])('hashes %j to the published FNV-1a value %i', (text, expected) => {
    expect(fnv1a32(text)).toBe(expected);
  });

  it('always returns an unsigned 32-bit integer', () => {
    const random = seededRandom(7);
    for (let i = 0; i < 2000; i += 1) {
      const value = fnv1a32(`k${random()}`);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(0xffffffff);
    }
  });

  it('agrees with a BigInt reference implementation on 3000 random strings, ASCII and Unicode', () => {
    const random = seededRandom(42);
    const randomText = () => {
      const length = Math.floor(random() * 40);
      let text = '';
      for (let i = 0; i < length; i += 1) {
        // Any code point except the surrogate range, which is not valid on its own.
        let point = Math.floor(random() * 0x10ffff);
        if (point >= 0xd800 && point <= 0xdfff) point = 0x41;
        text += String.fromCodePoint(point);
      }
      return text;
    };
    for (let i = 0; i < 3000; i += 1) {
      const text = randomText();
      expect(fnv1a32(text), JSON.stringify(text)).toBe(referenceFnv1a32(text));
    }
  });

  it('hashes UTF-8 bytes, not UTF-16 code units', () => {
    // "é" is one UTF-16 unit (0xe9) but two UTF-8 bytes (0xc3 0xa9). SPEC section 5 requires the bytes.
    expect(fnv1a32('é')).toBe(referenceFnv1a32Bytes([0xc3, 0xa9]));
    expect(fnv1a32('é')).not.toBe(referenceFnv1a32Bytes([0xe9]));
  });
});

describe('bucket', () => {
  // The vectors from SPEC section 5, computed independently of this code.
  it.each([
    ['s1', 'new-checkout', 'user-1', 5459],
    ['s1', 'new-checkout', 'user-2', 3078],
    ['s1', 'new-checkout', 'usér-1', 4374],
  ])('puts %s:%s:%s in bucket %i', (salt, flagKey, targetingKey, expected) => {
    expect(bucket(salt, flagKey, targetingKey)).toBe(expected);
  });

  it('is the hash of "salt:flagKey:targetingKey" modulo 10000', () => {
    expect(bucket('s', 'f', 'u')).toBe(fnv1a32('s:f:u') % 10000);
  });

  it('stays within 0 to 9999 for 20000 different users', () => {
    for (let i = 0; i < 20000; i += 1) {
      const value = bucket('salt', 'flag', `user-${i}`);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(TOTAL_WEIGHT);
    }
  });

  it('reaches both ends of the range', () => {
    const seen = new Set();
    for (let i = 0; i < 200000; i += 1) seen.add(bucket('salt', 'flag', `user-${i}`));

    expect(seen.has(0)).toBe(true);
    expect(seen.has(9999)).toBe(true);
    expect(seen.size).toBe(10000);
  });

  it('is the same every time for the same input', () => {
    const first = bucket('s1', 'new-checkout', 'user-1');
    for (let i = 0; i < 100; i += 1) expect(bucket('s1', 'new-checkout', 'user-1')).toBe(first);
  });

  it.each([
    ['salt', ['s2', 'new-checkout', 'user-1']],
    ['flag key', ['s1', 'other-flag', 'user-1']],
    ['targeting key', ['s1', 'new-checkout', 'user-3']],
  ])('changes when only the %s changes', (_part, [salt, flagKey, targetingKey]) => {
    expect(bucket(salt, flagKey, targetingKey)).not.toBe(bucket('s1', 'new-checkout', 'user-1'));
  });

  describe('Unicode targeting keys', () => {
    // Expected values were produced by the BigInt reference above, run on "s1:new-checkout:<key>".
    it.each([
      ['an emoji', '😀-user', 1149],
      ['CJK characters', '用户-42', 9319],
      ['right-to-left text', 'مستخدم-7', 8354],
      ['a precomposed accent (NFC)', 'café', 7144],
      ['a combining accent (NFD)', 'café', 5440],
    ])('buckets %s', (_label, key, expected) => {
      expect(bucket('s1', 'new-checkout', key)).toBe(expected);
    });

    it('does not normalise: the same word in NFC and NFD is two different users', () => {
      // Normalising would silently merge ids that the application treats as different, and would
      // have to be reproduced exactly by every future SDK. Callers must send a consistent form.
      expect('café'.normalize('NFD')).toBe('café');
      expect(bucket('s1', 'new-checkout', 'café')).not.toBe(bucket('s1', 'new-checkout', 'café'));
    });

    it('treats an astral character as four bytes, not as two separate surrogate halves', () => {
      expect(fnv1a32('😀')).toBe(referenceFnv1a32('😀'));
      expect(fnv1a32('😀')).not.toBe(fnv1a32('\ud83d'));
    });
  });
});

describe('pickRolloutEntry', () => {
  const rollout = (...weights) =>
    weights.map((weight, index) => ({ variation: `v${index + 1}`, weight }));

  // Ranges are [start, end): with 1000 first, bucket 999 is the last of the first entry.
  it.each([
    ['1000/9000', [1000, 9000], 0, 'v1'],
    ['1000/9000', [1000, 9000], 999, 'v1'],
    ['1000/9000', [1000, 9000], 1000, 'v2'],
    ['1000/9000', [1000, 9000], 9999, 'v2'],
    ['0/10000', [0, 10000], 0, 'v2'],
    ['0/10000', [0, 10000], 9999, 'v2'],
    ['10000/0', [10000, 0], 0, 'v1'],
    ['10000/0', [10000, 0], 9999, 'v1'],
    ['3333/3333/3334', [3333, 3333, 3334], 3332, 'v1'],
    ['3333/3333/3334', [3333, 3333, 3334], 3333, 'v2'],
    ['3333/3333/3334', [3333, 3333, 3334], 6665, 'v2'],
    ['3333/3333/3334', [3333, 3333, 3334], 6666, 'v3'],
    ['3333/3333/3334', [3333, 3333, 3334], 9999, 'v3'],
    ['0/5000/0/5000', [0, 5000, 0, 5000], 0, 'v2'],
    ['0/5000/0/5000', [0, 5000, 0, 5000], 4999, 'v2'],
    ['0/5000/0/5000', [0, 5000, 0, 5000], 5000, 'v4'],
    ['1/9999', [1, 9999], 0, 'v1'],
    ['1/9999', [1, 9999], 1, 'v2'],
    ['9999/1', [9999, 1], 9998, 'v1'],
    ['9999/1', [9999, 1], 9999, 'v2'],
  ])('with weights %s, bucket %i goes to %s', (_label, weights, bucketValue, expected) => {
    expect(pickRolloutEntry(rollout(...weights), bucketValue).variation).toBe(expected);
  });

  it('reports the range of the entry it picked', () => {
    expect(pickRolloutEntry(rollout(1000, 9000), 4000)).toEqual({
      variation: 'v2',
      start: 1000,
      end: 10000,
    });
    expect(pickRolloutEntry(rollout(1000, 9000), 0)).toEqual({
      variation: 'v1',
      start: 0,
      end: 1000,
    });
  });

  it.each([[-1], [10000], [10001], [1.5], [Number.NaN], ['500'], [null], [undefined]])(
    'returns null for the invalid bucket %j',
    (bucketValue) => {
      expect(pickRolloutEntry(rollout(5000, 5000), bucketValue)).toBeNull();
    },
  );

  it('returns null when the weights do not cover the bucket', () => {
    expect(pickRolloutEntry(rollout(1000, 1000), 5000)).toBeNull();
    expect(pickRolloutEntry([], 0)).toBeNull();
  });
});

describe('rolloutProblem', () => {
  const entry = (variation, weight) => ({ variation, weight });

  it.each([
    ['one entry at 100%', [entry('on', 10000)]],
    ['two entries', [entry('on', 1000), entry('off', 9000)]],
    ['a zero weight', [entry('on', 0), entry('off', 10000)]],
  ])('accepts %s', (_label, rollout) => {
    expect(rolloutProblem(rollout)).toBeNull();
  });

  it.each([
    ['not a list', 'on', /empty/],
    ['null', null, /empty/],
    ['an empty list', [], /empty/],
    [
      'weights adding up to less than 10000',
      [entry('on', 5000), entry('off', 4999)],
      /add up to 9999/,
    ],
    [
      'weights adding up to more than 10000',
      [entry('on', 6000), entry('off', 4001)],
      /add up to 10001/,
    ],
    ['a negative weight', [entry('on', -1), entry('off', 10001)], /entry 1 has an invalid weight/],
    ['a weight above 10000', [entry('on', 10001)], /invalid weight/],
    [
      'a fractional weight',
      [entry('on', 5000.5), entry('off', 4999.5)],
      /entry 1 has an invalid weight/,
    ],
    ['a string weight', [entry('on', '10000')], /invalid weight/],
    ['a missing weight', [{ variation: 'on' }], /invalid weight/],
    ['a missing variation', [{ weight: 10000 }], /entry 1 has no variation/],
    ['a non-object entry', ['on'], /entry 1 has no variation/],
    ['a null entry', [null], /entry 1 has no variation/],
  ])('rejects %s', (_label, rollout, message) => {
    expect(rolloutProblem(rollout)).toMatch(message);
  });
});
