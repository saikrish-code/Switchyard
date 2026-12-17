import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Tab, TabList, TabPanel, Tabs } from './index.js';

function Demo(props) {
  return (
    <Tabs defaultValue="targeting" {...props}>
      <TabList aria-label="Flag sections">
        <Tab value="targeting">Targeting</Tab>
        <Tab value="variations">Variations</Tab>
        <Tab value="locked" disabled>
          Locked
        </Tab>
        <Tab value="history">History</Tab>
      </TabList>
      <TabPanel value="targeting">Targeting panel</TabPanel>
      <TabPanel value="variations">Variations panel</TabPanel>
      <TabPanel value="locked">Locked panel</TabPanel>
      <TabPanel value="history">History panel</TabPanel>
    </Tabs>
  );
}

describe('Tabs', () => {
  it('shows the selected tab and only its panel, wired together with aria', () => {
    render(<Demo />);

    const tab = screen.getByRole('tab', { name: 'Targeting' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tablist', { name: 'Flag sections' })).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel', { name: 'Targeting' });
    expect(panel).toHaveTextContent('Targeting panel');
    expect(tab).toHaveAttribute('aria-controls', panel.id);
    expect(screen.queryByText('Variations panel')).not.toBeInTheDocument();
  });

  it('keeps only the selected tab in the tab order', () => {
    render(<Demo />);

    expect(screen.getByRole('tab', { name: 'Targeting' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Variations' })).toHaveAttribute('tabindex', '-1');
  });

  it('selects a tab on click', async () => {
    const user = userEvent.setup();
    render(<Demo />);

    await user.click(screen.getByRole('tab', { name: 'Variations' }));

    expect(screen.getByRole('tab', { name: 'Variations' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Variations panel')).toBeInTheDocument();
    expect(screen.queryByText('Targeting panel')).not.toBeInTheDocument();
  });

  it('moves and selects with the arrow keys, skips disabled tabs and wraps around', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.tab();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Variations' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
    expect(screen.getByText('History panel')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Targeting' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
  });

  it('jumps with Home and End', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.tab();

    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Targeting' })).toHaveFocus();
  });

  it('cannot select a disabled tab', async () => {
    const user = userEvent.setup();
    render(<Demo />);

    await user.click(screen.getByRole('tab', { name: 'Locked' }));

    expect(screen.getByRole('tab', { name: 'Locked' })).toHaveAttribute('aria-selected', 'false');
  });

  it('can be controlled, so the active tab can live in the URL', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    function Controlled() {
      const [value, setValue] = useState('history');
      return (
        <Demo
          value={value}
          onValueChange={(next) => {
            onValueChange(next);
            setValue(next);
          }}
        />
      );
    }
    render(<Controlled />);

    expect(screen.getByText('History panel')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Targeting' }));

    expect(onValueChange).toHaveBeenCalledWith('targeting');
    expect(screen.getByText('Targeting panel')).toBeInTheDocument();
  });

  it('only asks to change; a controlled tab stays put until the parent agrees', async () => {
    const user = userEvent.setup();
    render(<Demo value="targeting" onValueChange={() => {}} />);

    await user.click(screen.getByRole('tab', { name: 'Variations' }));

    expect(screen.getByRole('tab', { name: 'Targeting' })).toHaveAttribute('aria-selected', 'true');
  });
});
