import { Plus } from 'lucide-react';
import { AnimatedList, AnimatedListItem } from '../../components/motion/AnimatedList.jsx';
import { Button } from '../../components/ui/index.js';
import { LIMITS } from './operators.js';
import { RuleCard } from './RuleCard.jsx';

/**
 * The ordered list of rules. Adding, removing and moving a rule animates the neighbours into place
 * (instantly with reduced motion). Cards are keyed by their stable `uiKey`, never their position, so a
 * move reads as a move.
 */
export function RuleBuilder({ rules, variationKeys, errors, dispatch, readOnly = false }) {
  return (
    <section aria-labelledby="rules-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="rules-title" className="text-sm font-semibold text-text">
          Rules
        </h3>
        <p className="text-[13px] text-muted">
          Tried in order, after individual targets. The first rule whose clauses all match decides;
          if none match, the default rule applies.
        </p>
      </div>
      {rules.length === 0 && (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-[13px] text-muted">
          No rules. Everyone who is not an individual target gets the default rule.
        </p>
      )}
      <AnimatedList className="flex flex-col gap-3">
        {rules.map((rule, index) => (
          <AnimatedListItem key={rule.uiKey}>
            <RuleCard
              rule={rule}
              index={index}
              count={rules.length}
              variationKeys={variationKeys}
              errors={errors}
              dispatch={dispatch}
              readOnly={readOnly}
            />
          </AnimatedListItem>
        ))}
      </AnimatedList>
      {errors.rules && <p className="text-xs text-off-fg">{errors.rules}</p>}
      {!readOnly && (
        <Button
          className="w-fit"
          disabled={rules.length >= LIMITS.rules}
          onClick={() => dispatch({ type: 'addRule', variationKeys })}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add rule
        </Button>
      )}
    </section>
  );
}
