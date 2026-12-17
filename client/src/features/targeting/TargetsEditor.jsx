import { Badge } from '../../components/ui/index.js';
import { normalize, targetValuesFor } from './configModel.js';
import { ChipInput } from './ChipInput.jsx';
import { LIMITS } from './operators.js';

/**
 * Individual targets: named users who always get a particular variation, before any rule is tried.
 * One list per variation. A key can be in only one list (the editor flags a key that is in two).
 */
export function TargetsEditor({ draft, variationKeys, dispatch, errors, readOnly = false }) {
  // Error paths use the sent form of the targets (empty lists left out, sorted), so find each list's place in it.
  const sent = normalize(draft).targets;
  const total = draft.targets.reduce((sum, target) => sum + target.values.length, 0);

  return (
    <section aria-labelledby="targets-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="targets-title" className="text-sm font-semibold text-text">
          Individual targets
        </h3>
        <p className="text-[13px] text-muted">
          These targeting keys get the chosen variation whatever the rules say. A key can be in one
          list only.
          {total > 0 && <span className="ml-1">{total} in total.</span>}
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {variationKeys.map((variation) => {
          const values = targetValuesFor(draft, variation);
          const listIndex = sent.findIndex((target) => target.variation === variation);
          const chips = values.map((value, index) => ({
            id: `${variation}:${index}:${value}`,
            text: value,
            error: errors[`targets.${listIndex}.values.${index}`],
          }));
          return (
            <li key={variation} className="flex flex-col gap-1.5">
              <span className="flex items-center gap-2 text-xs font-medium text-text">
                Serve <Badge className="font-mono">{variation}</Badge> to
              </span>
              <ChipInput
                label={`Targeting keys for ${variation}`}
                placeholder="Type a targeting key, press Enter"
                chips={chips}
                disabled={readOnly}
                error={listIndex >= 0 ? errors[`targets.${listIndex}.variation`] : undefined}
                onAdd={(tokens) => {
                  const known = new Set(values);
                  const fresh = tokens.filter(
                    (token) => !known.has(token) && token.length <= LIMITS.textChars,
                  );
                  if (fresh.length > 0)
                    dispatch({
                      type: 'setTargetValues',
                      variation,
                      values: [...values, ...[...new Set(fresh)]],
                    });
                }}
                onRemove={(index) =>
                  dispatch({
                    type: 'setTargetValues',
                    variation,
                    values: values.filter((_, i) => i !== index),
                  })
                }
              />
            </li>
          );
        })}
      </ul>
      {errors.targets && <p className="text-xs text-off-fg">{errors.targets}</p>}
    </section>
  );
}
