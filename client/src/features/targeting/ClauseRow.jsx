import { X } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Select } from '../../components/ui/index.js';
import { ChipInput } from './ChipInput.jsx';
import { LIMITS, OPERATORS, OPERATOR_NAMES, TYPES_FOR } from './operators.js';

const TYPE_LABELS = { string: 'text', number: 'number', boolean: 'true / false' };

// A value keeps its type, because comparison is strict ("5" does not equal 5): text is shown in quotes.
const show = (value) => (typeof value === 'string' ? `"${value}"` : String(value));

const typeOf = (value) =>
  typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';

/**
 * One condition: attribute, operator and values. All the clauses of a rule must match (they are ANDed).
 * Values are typed chips, because the evaluator compares strictly: the number 5 and the text "5" differ.
 * @param {{ clause: object, label: string, path: string, errors: Record<string, string>, onChange: (patch: object) => void, onRemove: () => void, canRemove: boolean, readOnly?: boolean }} props
 * `label` names the clause in accessible names ("Rule 1 clause 2"); `path` is its path in the config.
 */
export function ClauseRow({
  clause,
  label,
  path,
  errors,
  onChange,
  onRemove,
  canRemove,
  readOnly = false,
}) {
  const shape = OPERATORS[clause.operator];
  const allowed = TYPES_FOR[shape.valueType];
  const [chosen, setChosen] = useState(() => typeOf(clause.values[0]));
  const addAs = allowed.includes(chosen) ? chosen : allowed[0];
  const [problem, setProblem] = useState(null);

  function add(tokens) {
    const values = [];
    for (const token of tokens) {
      if (addAs === 'number') {
        const number = Number(token);
        if (!Number.isFinite(number)) return setProblem(`"${token}" is not a number.`);
        values.push(number);
      } else values.push(token);
    }
    setProblem(null);
    onChange({ values: [...clause.values, ...values] });
  }

  const chips = clause.values.map((value, index) => ({
    id: `${index}:${typeof value}:${value}`,
    text: show(value),
    error: errors[`${path}.values.${index}`],
  }));

  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-start gap-2">
      <label className="flex h-8 items-center gap-1.5 text-xs font-medium text-muted">
        <input
          type="checkbox"
          checked={clause.negate}
          disabled={readOnly}
          aria-label={`${label}: negate`}
          onChange={(event) => onChange({ negate: event.target.checked })}
          className="size-3.5 accent-primary"
        />
        NOT
      </label>
      <Input
        aria-label={`${label}: attribute`}
        placeholder="attribute, e.g. country"
        wrapperClassName="w-44"
        mono
        value={clause.attribute}
        disabled={readOnly}
        maxLength={LIMITS.attributeChars + 20}
        error={errors[`${path}.attribute`]}
        onChange={(event) => onChange({ attribute: event.target.value })}
      />
      <Select
        aria-label={`${label}: operator`}
        wrapperClassName="w-44"
        value={clause.operator}
        disabled={readOnly}
        error={errors[`${path}.operator`]}
        onChange={(event) => onChange({ operator: event.target.value })}
      >
        {OPERATOR_NAMES.map((name) => (
          <option key={name} value={name}>
            {OPERATORS[name].label}
          </option>
        ))}
      </Select>
      <div className="flex min-w-60 flex-1 flex-col gap-1.5">
        <ChipInput
          label={`${label}: values`}
          chips={chips}
          disabled={readOnly}
          placeholder={
            addAs === 'number' ? 'Type a number, press Enter' : 'Type a value, press Enter'
          }
          // What was just typed explains itself ("abc" is not a number); the list-level message
          // ("Add at least one value") would hide it while the list is still empty.
          error={problem ?? errors[`${path}.values`]}
          inputMode={addAs === 'number' ? 'decimal' : undefined}
          onAdd={add}
          onRemove={(index) => onChange({ values: clause.values.filter((_, i) => i !== index) })}
        />
        {!readOnly && (allowed.length > 1 || addAs === 'boolean') && (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={`${label}: type of the next value`}
              wrapperClassName="w-36"
              value={addAs}
              onChange={(event) => setChosen(event.target.value)}
            >
              {allowed.map((type) => (
                <option key={type} value={type}>
                  Add as {TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
            {addAs === 'boolean' &&
              [true, false].map((value) => (
                <Button
                  key={String(value)}
                  size="sm"
                  onClick={() => onChange({ values: [...clause.values, value] })}
                >
                  Add {String(value)}
                </Button>
              ))}
          </div>
        )}
      </div>
      {!readOnly && (
        <Button
          variant="ghost"
          aria-label={`Remove ${label}`}
          disabled={!canRemove}
          title={canRemove ? undefined : 'A rule needs at least one clause.'}
          onClick={onRemove}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      )}
    </div>
  );
}
