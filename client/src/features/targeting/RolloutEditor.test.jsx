import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { RolloutEditor } from './RolloutEditor.jsx';

const total = (rollout) => rollout.reduce((sum, entry) => sum + entry.weight, 0);
const weights = (rollout) => rollout.map((entry) => entry.weight);

// The editor is controlled, so tests keep its state the way the page does and record every change.
function renderEditor(initial, props = {}) {
  const emitted = [];
  function Harness() {
    const [rollout, setRollout] = useState(initial);
    return (
      <RolloutEditor
        name="Default rule"
        rollout={rollout}
        onChange={(next) => {
          emitted.push(next);
          setRollout(next);
        }}
        {...props}
      />
    );
  }
  render(<Harness />);
  return { emitted, last: () => emitted.at(-1) };
}

const split = (...entries) => entries.map(([variation, weight]) => ({ variation, weight }));
const box = (variation) =>
  screen.getByRole('spinbutton', { name: `Default rule: ${variation} percent` });
const slider = (variation) =>
  screen.getByRole('slider', { name: `Default rule: ${variation} percentage` });

describe('RolloutEditor', () => {
  it('shows every variation with its percentage and a total of 100%', () => {
    renderEditor(split(['a', 3400], ['b', 3300], ['c', 3300]));

    expect(box('a')).toHaveValue(34);
    expect(box('b')).toHaveValue(33);
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('rescales the others in proportion when one box changes, keeping the total at 100%', () => {
    const { last } = renderEditor(split(['a', 5000], ['b', 3000], ['c', 2000]));

    fireEvent.change(box('a'), { target: { value: '60' } });

    // 40% is left, shared 3:2 between b and c.
    expect(weights(last())).toEqual([6000, 2400, 1600]);
  });

  it.each([
    ['0', 0],
    ['0.01', 1],
    ['12.34', 1234],
    ['33.33', 3333],
    ['50', 5000],
    ['99.99', 9999],
    ['100', 10000],
  ])('always adds up to exactly 100%% after typing %s%% in any box', (typed, basisPoints) => {
    const { emitted } = renderEditor(split(['a', 3400], ['b', 3300], ['c', 3300]));

    for (const variation of ['a', 'b', 'c']) {
      fireEvent.change(box(variation), { target: { value: typed } });
      expect(total(emitted.at(-1))).toBe(10000);
      expect(emitted.at(-1).find((entry) => entry.variation === variation).weight).toBe(
        basisPoints,
      );
      expect(emitted.at(-1).every((entry) => Number.isInteger(entry.weight))).toBe(true);
    }
  });

  it('clamps a value over 100% or under 0% instead of breaking the total', () => {
    const { last } = renderEditor(split(['a', 5000], ['b', 5000]));

    fireEvent.change(box('a'), { target: { value: '150' } });
    expect(weights(last())).toEqual([10000, 0]);

    fireEvent.change(box('a'), { target: { value: '-20' } });
    expect(weights(last())).toEqual([0, 10000]);
  });

  it('shares the remainder equally when every other variation was at 0%', () => {
    const { last } = renderEditor(split(['a', 10000], ['b', 0], ['c', 0]));

    fireEvent.change(box('a'), { target: { value: '50' } });

    expect(weights(last())).toEqual([5000, 2500, 2500]);
  });

  it('keeps the total when a slider moves', () => {
    const { last } = renderEditor(split(['on', 1000], ['off', 9000]));

    fireEvent.change(slider('on'), { target: { value: '2500' } });

    expect(weights(last())).toEqual([2500, 7500]);
  });

  it('does not change anything while a box is empty or not a number', () => {
    const { emitted } = renderEditor(split(['a', 5000], ['b', 5000]));

    fireEvent.change(box('a'), { target: { value: '' } });

    expect(emitted).toHaveLength(0);
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('keeps the order of the variations, because order decides who moves when weights change', () => {
    const { last } = renderEditor(split(['z', 2000], ['a', 8000]));

    fireEvent.change(box('z'), { target: { value: '30' } });

    expect(last().map((entry) => entry.variation)).toEqual(['z', 'a']);
  });

  it('cannot be edited when read only', () => {
    renderEditor(split(['a', 5000], ['b', 5000]), { readOnly: true });

    expect(box('a')).toBeDisabled();
    expect(slider('b')).toBeDisabled();
  });

  it('shows an error passed to it', () => {
    renderEditor(split(['a', 5000], ['b', 4000]), {
      error: 'Percentages must add up to 100% (they add up to 90%).',
    });

    expect(screen.getByText(/they add up to 90%/)).toBeInTheDocument();
  });
});
