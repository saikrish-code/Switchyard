import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AnimatedList, AnimatedListItem } from './AnimatedList.jsx';
import { CountUp } from './CountUp.jsx';
import { PageTransition } from './PageTransition.jsx';
import { StaggerGroup, StaggerRow } from './Stagger.jsx';

describe('CountUp', () => {
  it('ends on the formatted value', async () => {
    render(<CountUp value={1234} />);

    await waitFor(() => expect(screen.getAllByText('1,234').length).toBeGreaterThan(0), {
      timeout: 2000,
    });
  });

  it('tells screen readers the final value at once, never the numbers on the way up', () => {
    const { container } = render(<CountUp value={1234} />);

    expect(container.querySelector('.sr-only')).toHaveTextContent('1,234');
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('starts from zero rather than showing the final value and then jumping back', () => {
    const { container } = render(<CountUp value={500} />);

    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('0');
  });

  it('counts only once: a later change shows at once', async () => {
    function Harness() {
      const [value, setValue] = useState(10);
      return (
        <>
          <CountUp value={value} />
          <button onClick={() => setValue(99)}>change</button>
        </>
      );
    }
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    await waitFor(
      () => expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('10'),
      { timeout: 2000 },
    );

    // Let the last frame's completion callback run before the value changes.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

    await user.click(screen.getByRole('button', { name: 'change' }));

    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('99');
  });

  it('uses a custom format', async () => {
    render(<CountUp value={42} format={(n) => `${Math.round(n)}%`} />);

    await waitFor(() => expect(screen.getAllByText('42%').length).toBeGreaterThan(0), {
      timeout: 2000,
    });
  });
});

// motion starts a hidden element at opacity 0.001, not exactly 0.
const hiddenAtStart = (element) => Number(element.style.opacity) < 0.1;

function Table({ rows }) {
  return (
    <table>
      <StaggerGroup>
        {rows.map((key, index) => (
          <StaggerRow key={key} index={index} data-testid={key}>
            <td>{key}</td>
          </StaggerRow>
        ))}
      </StaggerGroup>
    </table>
  );
}

describe('Stagger', () => {
  it('starts every row of the first batch hidden, so they can enter one after another', () => {
    render(<Table rows={['a', 'b', 'c']} />);

    for (const key of ['a', 'b', 'c']) {
      expect(hiddenAtStart(screen.getByTestId(key))).toBe(true);
    }
  });

  it('shows rows that arrive later at once: the list does not replay while it is used', () => {
    const { rerender } = render(<Table rows={['a', 'b']} />);

    rerender(<Table rows={['a', 'b', 'c']} />);

    expect(screen.getByTestId('c').style.opacity).toBe('1');
  });

  it('animates again when the whole table is mounted again', () => {
    const first = render(<Table rows={['a']} />);
    first.unmount();

    render(<Table rows={['a']} />);

    expect(hiddenAtStart(screen.getByTestId('a'))).toBe(true);
  });

  it('does not count skeleton rows as the first load', () => {
    function Loading({ ready }) {
      return (
        <table>
          <StaggerGroup>
            {ready ? (
              <StaggerRow data-testid="real">
                <td>real</td>
              </StaggerRow>
            ) : (
              <tr data-testid="skeleton">
                <td>…</td>
              </tr>
            )}
          </StaggerGroup>
        </table>
      );
    }
    const { rerender } = render(<Loading ready={false} />);

    rerender(<Loading ready />);

    expect(hiddenAtStart(screen.getByTestId('real'))).toBe(true);
  });

  it('must be used inside a group', () => {
    const error = console.error;
    console.error = () => {};
    const swallow = (event) => event.preventDefault();
    window.addEventListener('error', swallow);
    try {
      expect(() => render(<StaggerRow />)).toThrow(/StaggerGroup/);
    } finally {
      console.error = error;
      window.removeEventListener('error', swallow);
    }
  });
});

describe('AnimatedList', () => {
  function Rules({ ids }) {
    return (
      <AnimatedList aria-label="Rules">
        {ids.map((id) => (
          <AnimatedListItem key={id}>rule {id}</AnimatedListItem>
        ))}
      </AnimatedList>
    );
  }

  it('renders its items', () => {
    render(<Rules ids={[1, 2]} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('adds an item, and removes it once its exit animation has finished', async () => {
    const { rerender } = render(<Rules ids={[1, 2]} />);

    rerender(<Rules ids={[1, 2, 3]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    rerender(<Rules ids={[1, 3]} />);

    await waitFor(() => expect(screen.queryByText('rule 2')).not.toBeInTheDocument());
  });

  it('keeps items in the order they are given when they are reordered', () => {
    const { rerender } = render(<Rules ids={[1, 2, 3]} />);

    rerender(<Rules ids={[3, 1, 2]} />);

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'rule 3',
      'rule 1',
      'rule 2',
    ]);
  });
});

describe('PageTransition', () => {
  function renderApp() {
    const routes = [
      {
        element: (
          <PageTransition>
            <Outlet />
          </PageTransition>
        ),
        children: [
          {
            path: '/a',
            element: (
              <>
                <p>page a</p>
                <Link to="/b">go to b</Link>
                <Link to="/a?tab=history">same page, new query</Link>
              </>
            ),
          },
          { path: '/b', element: <p>page b</p> },
        ],
      },
    ];
    return render(
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/a'] })} />,
    );
  }
  const wrapperOf = (text) => screen.getByText(text).closest('div');

  it('fades the page in from slightly below', () => {
    renderApp();

    expect(hiddenAtStart(wrapperOf('page a'))).toBe(true);
  });

  it('mounts a fresh wrapper, so the animation replays, when the path changes', async () => {
    const user = userEvent.setup();
    renderApp();
    const before = wrapperOf('page a');

    await user.click(screen.getByRole('link', { name: 'go to b' }));

    expect(screen.getByText('page b')).toBeInTheDocument();
    expect(wrapperOf('page b')).not.toBe(before);
  });

  it('keeps the same wrapper, so nothing replays, when only the query string changes', async () => {
    const user = userEvent.setup();
    renderApp();
    const before = wrapperOf('page a');

    await user.click(screen.getByRole('link', { name: 'same page, new query' }));

    expect(wrapperOf('page a')).toBe(before);
  });
});
