import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DURATION, useMotion } from './motion.js';

describe('motion presets', () => {
  it('keeps UI transitions between 150 and 250 ms', () => {
    expect(DURATION).toEqual({ fast: 0.15, base: 0.2, slow: 0.25 });
  });

  it('uses ease-out for transitions and a spring only for the toggle thumb', () => {
    const { result } = renderHook(() => useMotion());

    expect(result.current.reduced).toBe(false);
    for (const name of ['fast', 'base', 'slow']) {
      expect(result.current[name].ease).toEqual([0.16, 1, 0.3, 1]);
      expect(result.current[name].type).toBeUndefined();
    }
    expect(result.current.spring.type).toBe('spring');
  });
});
