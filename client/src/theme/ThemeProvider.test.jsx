import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../components/ui/index.js';
import { AppProviders } from '../app/AppProviders.jsx';
import { useTheme } from './ThemeProvider.jsx';

const html = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  html.classList.add('dark'); // what public/theme-init.js does for a first visit
});
afterEach(() => {
  html.classList.add('dark');
  vi.restoreAllMocks();
});

describe('theme', () => {
  it('starts dark, because dark is the default', () => {
    render(<ThemeToggle />, { wrapper: AppProviders });

    expect(html).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('switches to light and back, updating <html> and remembering the choice', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />, { wrapper: AppProviders });

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));

    expect(html).not.toHaveClass('dark');
    expect(localStorage.getItem('switchyard-theme')).toBe('light');
    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(html).toHaveClass('dark');
    expect(localStorage.getItem('switchyard-theme')).toBe('dark');
  });

  it('follows what theme-init.js already put on the page', () => {
    html.classList.remove('dark');
    render(<ThemeToggle />, { wrapper: AppProviders });

    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument();
  });

  it('keeps working when storage is blocked', async () => {
    const user = userEvent.setup();
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      render(<ThemeToggle />, { wrapper: AppProviders });
      await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));

      expect(html).not.toHaveClass('dark');
    } finally {
      Storage.prototype.setItem = original;
    }
  });

  it('refuses to be used outside the provider', () => {
    const Probe = () => useTheme().theme;
    // React reports a render error to the console and jsdom reports it as an uncaught page error.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const swallow = (event) => event.preventDefault();
    window.addEventListener('error', swallow);

    try {
      expect(() => render(<Probe />)).toThrow(/ThemeProvider/);
    } finally {
      window.removeEventListener('error', swallow);
    }
  });
});
