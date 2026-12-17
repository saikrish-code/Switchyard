import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Inbox } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  EmptyState,
  Kbd,
  Skeleton,
  StatusPill,
} from './index.js';

afterEach(() => vi.restoreAllMocks());

describe('StatusPill and Badge', () => {
  it.each([
    ['on', 'On'],
    ['partial', 'Partial rollout'],
    ['off', 'Off'],
    ['stale', 'Stale'],
  ])('says %s in words, not only in colour', (status, words) => {
    render(<StatusPill status={status} />);

    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it('shows custom text next to the dot', () => {
    render(<StatusPill status="partial">25% rollout</StatusPill>);

    expect(screen.getByText('25% rollout')).toBeInTheDocument();
  });

  it('renders a badge with its text', () => {
    render(<Badge tone="primary">beta</Badge>);

    expect(screen.getByText('beta')).toBeInTheDocument();
  });
});

describe('Card', () => {
  it('renders header, title and content', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Rules</CardTitle>
        </CardHeader>
        <CardContent>Body</CardContent>
      </Card>,
    );

    expect(screen.getByRole('heading', { name: 'Rules' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('passes props through on both the plain and the interactive card', () => {
    render(
      <>
        <Card data-testid="plain" aria-label="plain card" />
        <Card interactive aria-label="lifting card" />
      </>,
    );

    expect(screen.getByLabelText('plain card')).toBeInTheDocument();
    expect(screen.getByLabelText('lifting card')).toBeInTheDocument();
  });
});

describe('EmptyState', () => {
  it('shows a heading, the explanation and the next step', () => {
    render(
      <EmptyState
        icon={Inbox}
        title="No flags yet"
        description="Create one."
        action={<Button>Create flag</Button>}
      />,
    );

    expect(screen.getByRole('heading', { name: 'No flags yet' })).toBeInTheDocument();
    expect(screen.getByText('Create one.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create flag' })).toBeInTheDocument();
  });

  it('uses the heading level it is given, so it fits the page outline', () => {
    render(<EmptyState title="Nothing" as="h2" />);

    expect(screen.getByRole('heading', { level: 2, name: 'Nothing' })).toBeInTheDocument();
  });
});

describe('Skeleton and Kbd', () => {
  it('hides the skeleton from assistive technology', () => {
    const { container } = render(<Skeleton className="h-4 w-10" />);

    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders a key as <kbd>', () => {
    render(<Kbd>Esc</Kbd>);

    expect(screen.getByText('Esc').tagName).toBe('KBD');
  });
});

describe('CodeBlock', () => {
  const code = '{\n  "enabled": true,\n  "weight": 2500,\n  "note": null\n}';

  it('shows the code unchanged, highlighted or not', () => {
    const { container } = render(<CodeBlock code={code} language="json" title="payload" />);

    expect(container.querySelector('code')).toHaveTextContent(
      /"enabled": true,\s+"weight": 2500,\s+"note": null/,
    );
  });

  it('colours keys, strings, numbers and literals differently', () => {
    const { container } = render(
      <CodeBlock code='{"a": "x", "b": 1, "c": false}' language="json" />,
    );

    const classes = [...container.querySelectorAll('code span')].map((span) => [
      span.textContent,
      span.className,
    ]);
    expect(classes).toEqual([
      ['"a"', 'text-accent'],
      ['"x"', 'text-on-fg'],
      ['"b"', 'text-accent'],
      ['1', 'text-partial-fg'],
      ['"c"', 'text-accent'],
      ['false', 'text-muted'],
    ]);
  });

  it('does not highlight plain text, and still shows broken JSON', () => {
    const { container } = render(<CodeBlock code="curl -H 'x'" />);
    render(<CodeBlock code='{"a": ' language="json" />);

    expect(container.querySelectorAll('code span')).toHaveLength(0);
    expect(screen.getByText(/"a"/)).toBeInTheDocument();
  });

  it('can be scrolled by keyboard, because it takes focus', () => {
    render(<CodeBlock code="x" title="payload" />);

    expect(screen.getByLabelText('payload code')).toHaveAttribute('tabindex', '0');
  });

  it('copies the code and says so', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<CodeBlock code={code} />);

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(writeText).toHaveBeenCalledWith(code);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Copied to clipboard');
  });

  it('stays quiet when the clipboard is blocked', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(<CodeBlock code="x" />);

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
  });
});
