import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, Card, Input } from '../../components/ui/index.js';
import { ClauseRow } from './ClauseRow.jsx';
import { LIMITS } from './operators.js';
import { ServeEditor } from './ServeEditor.jsx';

/**
 * One targeting rule: "if every clause matches, serve this". Rules are tried in order and the first
 * match wins, so each card can move up or down.
 * @param {{ rule: object, index: number, count: number, variationKeys: string[], errors: Record<string, string>, dispatch: Function, readOnly?: boolean }} props
 */
export function RuleCard({
  rule,
  index,
  count,
  variationKeys,
  errors,
  dispatch,
  readOnly = false,
}) {
  const number = index + 1;
  const path = `rules.${index}`;
  const act = (action) => dispatch({ ...action, ruleKey: rule.uiKey });
  const problems = Object.keys(errors).filter((key) => key.startsWith(`${path}.`)).length;

  return (
    <Card className="flex flex-col gap-4 p-4">
      <header className="flex flex-wrap items-start gap-3">
        <h4 className="flex h-8 items-center text-[13px] font-semibold text-text">Rule {number}</h4>
        <Input
          aria-label={`Rule ${number} description`}
          placeholder="Description (optional), e.g. Beta testers in India"
          wrapperClassName="min-w-52 flex-1"
          value={rule.description}
          disabled={readOnly}
          error={errors[`${path}.description`]}
          onChange={(event) =>
            act({ type: 'updateRule', patch: { description: event.target.value } })
          }
        />
        {!readOnly && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              aria-label={`Move rule ${number} up`}
              disabled={index === 0}
              onClick={() => act({ type: 'moveRule', direction: -1 })}
            >
              <ArrowUp aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Move rule ${number} down`}
              disabled={index === count - 1}
              onClick={() => act({ type: 'moveRule', direction: 1 })}
            >
              <ArrowDown aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Remove rule ${number}`}
              onClick={() => act({ type: 'removeRule' })}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </div>
        )}
      </header>

      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium text-muted">If all of these match</p>
        {rule.clauses.map((clause, clauseIndex) => (
          <div key={clause.uiKey} className="flex flex-col gap-2">
            {clauseIndex > 0 && <span className="text-xs font-medium text-muted">and</span>}
            <ClauseRow
              clause={clause}
              label={`Rule ${number} clause ${clauseIndex + 1}`}
              path={`${path}.clauses.${clauseIndex}`}
              errors={errors}
              readOnly={readOnly}
              canRemove={rule.clauses.length > 1}
              onChange={(patch) => act({ type: 'updateClause', clauseKey: clause.uiKey, patch })}
              onRemove={() => act({ type: 'removeClause', clauseKey: clause.uiKey })}
            />
          </div>
        ))}
        {errors[`${path}.clauses`] && (
          <p className="text-xs text-off-fg">{errors[`${path}.clauses`]}</p>
        )}
        {!readOnly && (
          <Button
            size="sm"
            className="w-fit"
            disabled={rule.clauses.length >= LIMITS.clausesPerRule}
            onClick={() => act({ type: 'addClause' })}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Add clause
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-3">
        <p className="text-xs font-medium text-muted">Then</p>
        <ServeEditor
          name={`Rule ${number}`}
          serve={rule.serve}
          variationKeys={variationKeys}
          errors={errors}
          path={`${path}.serve`}
          readOnly={readOnly}
          onChange={(serve) => act({ type: 'updateRule', patch: { serve } })}
        />
      </div>
      {problems > 0 && (
        <p className="text-xs text-off-fg">
          {problems} {problems === 1 ? 'problem' : 'problems'} in this rule.
        </p>
      )}
    </Card>
  );
}
