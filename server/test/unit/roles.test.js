import { describe, expect, it } from 'vitest';
import { hasRole } from '../../src/lib/roles.js';

describe('hasRole', () => {
  it.each([
    ['viewer', 'viewer', true],
    ['viewer', 'editor', false],
    ['viewer', 'owner', false],
    ['editor', 'viewer', true],
    ['editor', 'editor', true],
    ['editor', 'owner', false],
    ['owner', 'viewer', true],
    ['owner', 'editor', true],
    ['owner', 'owner', true],
  ])('a %s meets a minimum of %s: %s', (actual, minimum, expected) => {
    expect(hasRole(actual, minimum)).toBe(expected);
  });

  it.each([[undefined], [null], ['admin'], ['']])(
    'never passes for the unknown role %j',
    (role) => {
      expect(hasRole(role, 'viewer')).toBe(false);
    },
  );
});
