import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { ErrorState } from './ErrorState.jsx';

// React and jsdom both print an uncaught render error; these tests expect one, so keep the output clean.
const swallow = (event) => event.preventDefault();
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.addEventListener('error', swallow);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.removeEventListener('error', swallow);
});

let shouldThrow = true;
function Bomb() {
  if (shouldThrow) throw new Error('internal detail that must not reach the screen');
  return <p>All fine</p>;
}

describe('ErrorBoundary', () => {
  it('replaces a crashed page with an error state and hides the internal message', () => {
    shouldThrow = true;

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('This page hit a problem');
    expect(screen.queryByText(/internal detail/)).not.toBeInTheDocument();
  });

  it('renders the page again when the user retries and the cause is gone', async () => {
    shouldThrow = true;
    const user = userEvent.setup();
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('All fine')).toBeInTheDocument();
  });

  it('clears the error when the route changes', () => {
    shouldThrow = true;
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Bomb />
      </ErrorBoundary>,
    );

    shouldThrow = false;
    rerender(
      <ErrorBoundary resetKey="/b">
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getByText('All fine')).toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('shows an API error message and the request id to quote', () => {
    const error = new ApiError({
      status: 500,
      code: 'X',
      message: 'The database is busy.',
      requestId: 'req-42',
    });

    render(<ErrorState error={error} />);

    expect(screen.getByRole('alert')).toHaveTextContent('The database is busy.');
    expect(screen.getByText('Request ID req-42')).toBeInTheDocument();
  });

  it('offers a retry only when there is something to retry', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<ErrorState error={new Error('x')} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();

    rerender(<ErrorState error={new Error('x')} onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
