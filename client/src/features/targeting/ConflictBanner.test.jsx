import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeConfig } from '../../test/fixtures.js';
import { ConflictBanner } from './ConflictBanner.jsx';

const base = makeConfig('new-checkout', 'production', { version: 3 });
const theirs = makeConfig('new-checkout', 'production', {
  version: 4,
  fallthrough: { variation: 'false' },
  updatedAt: new Date().toISOString(),
});

function show(props = {}) {
  const onReload = vi.fn();
  const onReapply = vi.fn();
  render(
    <ConflictBanner
      base={base}
      theirs={theirs}
      actor="bo@example.com"
      onReload={onReload}
      onReapply={onReapply}
      {...props}
    />,
  );
  return { onReload, onReapply };
}

describe('ConflictBanner', () => {
  it('announces who saved, which versions, and that nothing of mine was saved', () => {
    show();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Someone else changed this while you were editing');
    expect(alert).toHaveTextContent('bo@example.com saved');
    expect(alert).toHaveTextContent('version 3 to 4');
    expect(alert).toHaveTextContent('Your changes have not been saved.');
  });

  it('lists what they changed, old value then new value', () => {
    show();

    const changes = screen.getByRole('list', { name: 'Their changes' });
    expect(changes).toHaveTextContent('was');
    expect(changes).toHaveTextContent('now');
    expect(changes).toHaveTextContent('true');
    expect(changes).toHaveTextContent('false');
  });

  it('does not invent a name when the author is not known', () => {
    show({ actor: undefined });

    expect(screen.getByRole('alert')).toHaveTextContent('A new version was saved');
  });

  it('offers reload and reapply, and each does only its own thing', async () => {
    const user = userEvent.setup();
    const { onReload, onReapply } = show();

    await user.click(screen.getByRole('button', { name: 'Reapply mine on top' }));
    expect(onReapply).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Reload theirs (discard mine)' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
