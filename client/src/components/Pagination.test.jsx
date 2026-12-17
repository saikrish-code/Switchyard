import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination.jsx';

describe('Pagination', () => {
  it('shows nothing when everything fits on one page', () => {
    const { container } = render(
      <Pagination page={1} limit={20} total={20} onPageChange={() => {}} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('shows the range and the page, and disables Previous on the first page', () => {
    render(<Pagination page={1} limit={20} total={45} onPageChange={() => {}} />);

    expect(screen.getByText('1–20 of 45')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('shows a short last page and disables Next', () => {
    render(<Pagination page={3} limit={20} total={45} onPageChange={() => {}} />);

    expect(screen.getByText('41–45 of 45')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('asks for the page before or after the current one', async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={2} limit={20} total={45} onPageChange={onPageChange} />);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Previous' }));

    expect(onPageChange.mock.calls).toEqual([[3], [1]]);
  });
});
