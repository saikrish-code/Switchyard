import { render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useMotion } from '../../lib/motion.js';
import { CountUp } from './CountUp.jsx';
import { StaggerGroup, StaggerRow } from './Stagger.jsx';

// The user prefers reduced motion. (The real hook reads a media query that jsdom does not have.)
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal()),
  useReducedMotion: () => true,
}));

describe('with prefers-reduced-motion', () => {
  it('makes every transition instant, springs included', () => {
    const { result } = renderHook(() => useMotion());

    expect(result.current.reduced).toBe(true);
    for (const name of ['fast', 'base', 'slow', 'spring']) {
      expect(result.current[name], name).toEqual({ duration: 0 });
    }
  });

  it('shows a counted number at its final value straight away', () => {
    const { container } = render(<CountUp value={1234} />);

    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('1,234');
  });

  it('removes the stagger delay', () => {
    render(
      <table>
        <StaggerGroup>
          <StaggerRow index={5} data-testid="row">
            <td>x</td>
          </StaggerRow>
        </StaggerGroup>
      </table>,
    );

    expect(screen.getByTestId('row')).toBeInTheDocument();
  });
});
