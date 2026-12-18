import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';
import { describe, expect, it } from 'vitest';
import { draftReducer, emptyClause, emptyRule, normalize } from './configModel.js';
import { validateConfig } from './configSchema.js';
import { RuleBuilder } from './RuleBuilder.jsx';

const KEYS = ['true', 'false'];

const draftWith = (rules) => ({
  offVariation: 'false',
  targets: [],
  rules,
  fallthrough: { variation: 'true' },
});

const ruleWith = (clause, serve = { variation: 'true' }) => ({
  ...emptyRule(KEYS),
  clauses: [{ ...emptyClause(), ...clause }],
  serve,
});

// The page validates the draft and hands the messages down; the builder only shows them. Doing the
// same here tests the two together, as a person meets them.
function renderBuilder(rules, { readOnly = false } = {}) {
  let latest;
  function Harness() {
    const [draft, dispatch] = useReducer(draftReducer, draftWith(rules));
    latest = draft;
    const errors = validateConfig(normalize(draft), KEYS);
    return (
      <RuleBuilder
        rules={draft.rules}
        variationKeys={KEYS}
        errors={errors}
        dispatch={dispatch}
        readOnly={readOnly}
      />
    );
  }
  render(<Harness />);
  return { draft: () => latest };
}

describe('RuleBuilder: clauses that cannot be saved', () => {
  it('says an empty attribute and an empty value list are missing', () => {
    renderBuilder([ruleWith({ attribute: '', values: [] })]);

    expect(screen.getByText('Attribute is required.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one value.')).toBeInTheDocument();
    expect(screen.getByText('2 problems in this rule.')).toBeInTheDocument();
  });

  it('says a one-value operator cannot take several values', () => {
    renderBuilder([ruleWith({ attribute: 'country', operator: 'equals', values: ['IN', 'GB'] })]);

    expect(screen.getByText('equals needs exactly one value.')).toBeInTheDocument();
  });

  it('refuses text under a number operator and adds no chip', async () => {
    const user = userEvent.setup();
    const { draft } = renderBuilder([ruleWith({ attribute: 'age', operator: 'gt', values: [] })]);

    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: values' }), 'abc{Enter}');

    expect(screen.getByText('"abc" is not a number.')).toBeInTheDocument();
    expect(draft().rules[0].clauses[0].values).toEqual([]);
  });

  it('keeps a number as a number, because comparison is strict', async () => {
    const user = userEvent.setup();
    const { draft } = renderBuilder([ruleWith({ attribute: 'age', operator: 'gt', values: [] })]);

    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: values' }), '18{Enter}');

    expect(draft().rules[0].clauses[0].values).toEqual([18]);
    expect(screen.queryByText(/is not a number/)).not.toBeInTheDocument();
  });

  it('marks a value that the operator cannot compare when the operator changes under it', async () => {
    const user = userEvent.setup();
    renderBuilder([ruleWith({ attribute: 'country', operator: 'in', values: ['IN'] })]);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Rule 1 clause 1: operator' }),
      'gt',
    );

    expect(screen.getByText(/Must be a number./)).toBeInTheDocument();
  });

  it('says a rule serving a variation the flag does not have is wrong', () => {
    renderBuilder([ruleWith({ attribute: 'country', values: ['IN'] }, { variation: 'ghost' })]);

    expect(screen.getByText('Variation "ghost" does not exist on this flag.')).toBeInTheDocument();
  });

  it('says a rollout that does not add up to 100% is wrong', () => {
    renderBuilder([
      ruleWith(
        { attribute: 'country', values: ['IN'] },
        {
          rollout: [
            { variation: 'true', weight: 5000 },
            { variation: 'false', weight: 4000 },
          ],
        },
      ),
    ]);

    expect(
      screen.getByText(/Percentages must add up to 100% \(they add up to 90%\)/),
    ).toBeInTheDocument();
  });

  it('shows no problem for a complete clause', () => {
    renderBuilder([ruleWith({ attribute: 'country', operator: 'in', values: ['IN', 'GB'] })]);

    expect(screen.queryByText(/problem/)).not.toBeInTheDocument();
  });
});

describe('RuleBuilder: the list', () => {
  it('adds a rule with one empty clause, in order', async () => {
    const user = userEvent.setup();
    renderBuilder([]);
    expect(screen.getByText(/No rules/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add rule' }));

    expect(await screen.findByRole('group', { name: 'Rule 1 clause 1' })).toBeInTheDocument();
  });

  it('does not offer editing when read only', () => {
    renderBuilder([ruleWith({ attribute: 'country', values: ['IN'] })], { readOnly: true });

    expect(screen.queryByRole('button', { name: 'Add rule' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' })).toBeDisabled();
  });
});
