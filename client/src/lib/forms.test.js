import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import { applyApiError, safeNext } from './forms.js';

const apiError = (details, message = 'Request failed.') =>
  new ApiError({ status: 400, code: 'VALIDATION_ERROR', message, details });

describe('applyApiError', () => {
  it('puts each message under the field the server named', () => {
    const setError = vi.fn();

    applyApiError(apiError([{ path: 'email', message: 'Already registered.' }]), setError, [
      'email',
      'password',
    ]);

    expect(setError).toHaveBeenCalledOnce();
    expect(setError).toHaveBeenCalledWith('email', {
      type: 'server',
      message: 'Already registered.',
    });
  });

  it('maps a nested path such as variations.0.value to the field itself', () => {
    const setError = vi.fn();

    applyApiError(
      apiError([{ path: 'variations.0.value', message: 'Must be a string.' }]),
      setError,
      ['variations'],
    );

    expect(setError).toHaveBeenCalledWith('variations.0.value', {
      type: 'server',
      message: 'Must be a string.',
    });
  });

  it('shows the API message above the form when no detail names a field the form has', () => {
    const setError = vi.fn();

    applyApiError(apiError([{ path: 'unknown', message: 'x' }], 'Too many attempts.'), setError, [
      'email',
    ]);

    expect(setError).toHaveBeenCalledWith('root.server', {
      type: 'server',
      message: 'Too many attempts.',
    });
  });

  it('uses a generic message for anything that is not an ApiError, never the raw error text', () => {
    const setError = vi.fn();

    applyApiError(new TypeError('secret internals'), setError, ['email']);

    expect(setError).toHaveBeenCalledWith('root.server', {
      type: 'server',
      message: 'Something went wrong. Please try again.',
    });
  });
});

describe('safeNext', () => {
  it.each([
    ['/projects/abc?tab=x', '/projects/abc?tab=x'],
    ['//evil.example', '/projects'],
    ['https://evil.example', '/projects'],
    ['javascript:alert(1)', '/projects'],
    [null, '/projects'],
    [undefined, '/projects'],
    ['', '/projects'],
  ])('turns %j into %j', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
