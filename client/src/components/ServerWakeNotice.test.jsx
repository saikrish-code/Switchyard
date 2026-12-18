import { render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/server.js';
import { ServerWakeNotice } from './ServerWakeNotice.jsx';

describe('ServerWakeNotice', () => {
  it('says nothing when the server answers quickly', async () => {
    server.use(http.get('*/healthz', () => HttpResponse.json({ status: 'ok' })));
    render(<ServerWakeNotice delayMs={100} />);

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('explains the wait when the server is slow, and goes away when it answers', async () => {
    server.use(
      http.get('*/healthz', async () => {
        await delay(500);
        return HttpResponse.json({ status: 'ok' });
      }),
    );
    render(<ServerWakeNotice delayMs={100} />);

    expect(await screen.findByRole('status')).toHaveTextContent('Waking the server up');
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument(), {
      timeout: 2000,
    });
  });

  it('goes away when the check fails, because pages show their own errors', async () => {
    server.use(
      http.get('*/healthz', async () => {
        await delay(400);
        return HttpResponse.error();
      }),
    );
    render(<ServerWakeNotice delayMs={100} />);

    await screen.findByRole('status');
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument(), {
      timeout: 2000,
    });
  });
});
