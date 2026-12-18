import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { usePatchFlag } from '../../api/flags.js';
import { keys } from '../../api/queryKeys.js';
import { CommentDialog } from '../../components/CommentDialog.jsx';
import { Badge, Button, Input, useToast } from '../../components/ui/index.js';
import { valueProblem, parseValue, valueToText } from '../flags/variationValues.js';

const VARIATION_KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;

const schemaFor = (type) =>
  z
    .object({
      variations: z.array(z.object({ key: z.string(), value: z.string(), existing: z.boolean() })),
    })
    .superRefine(({ variations }, ctx) => {
      if (variations.length < 2)
        ctx.addIssue({
          code: 'custom',
          path: ['variations'],
          message: 'A flag needs at least 2 variations.',
        });
      if (variations.length > 20)
        ctx.addIssue({
          code: 'custom',
          path: ['variations'],
          message: 'A flag can have at most 20 variations.',
        });
      const seen = new Set();
      variations.forEach((variation, index) => {
        if (!VARIATION_KEY.test(variation.key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['variations', index, 'key'],
            message: 'Use lowercase letters, digits, dots, dashes or underscores.',
          });
        } else if (seen.has(variation.key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['variations', index, 'key'],
            message: 'Variation keys must be unique.',
          });
        }
        seen.add(variation.key);
        const problem = valueProblem(type, variation.value);
        if (problem)
          ctx.addIssue({ code: 'custom', path: ['variations', index, 'value'], message: problem });
      });
    });

const toForm = (flag) => ({
  variations: flag.variations.map((variation) => ({
    key: variation.key,
    value: valueToText(flag.type, variation.value),
    existing: true,
  })),
});

function ReadOnlyTable({ flag }) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Variations of {flag.key}</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="px-3 py-2.5 font-medium">
              Key
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {flag.variations.map((variation) => (
            <tr key={variation.key} className="border-t border-border">
              <th scope="row" className="px-3 py-2.5 text-left font-normal">
                <code className="font-mono text-xs text-text">{variation.key}</code>
              </th>
              <td className="px-3 py-2.5">
                <code className="font-mono text-xs break-all whitespace-pre-wrap text-muted">
                  {flag.type === 'json'
                    ? JSON.stringify(variation.value, null, 2)
                    : JSON.stringify(variation.value)}
                </code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The flag's variations. Boolean flags always have true and false. For the other types an editor can
 * change values, add variations and remove ones no config uses. Saving asks for a comment, because the
 * change applies in every environment at once.
 */
export function VariationsTab({ projectId, flag, canEdit }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const patch = usePatchFlag(projectId, flag.key);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const {
    register,
    control,
    getValues,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schemaFor(flag.type)), defaultValues: toForm(flag) });
  const { fields, append, remove } = useFieldArray({ control, name: 'variations' });

  // Show what the server now has after a save, a reload or someone else's edit, but never over edits in progress.
  useEffect(() => {
    if (!editing) reset(toForm(flag));
  }, [flag, editing, reset]);

  const editable = canEdit && !flag.archived && flag.type !== 'boolean';
  let note = null;
  if (flag.type === 'boolean') note = 'Boolean flags always have the variations true and false.';
  else if (flag.archived) note = 'Restore this flag to edit its variations.';
  else if (!canEdit) note = 'You have viewer access, so variations are read-only.';

  if (!editing) {
    return (
      <div className="flex flex-col gap-4">
        <ReadOnlyTable flag={flag} />
        <div className="flex items-center gap-3">
          {editable && <Button onClick={() => setEditing(true)}>Edit variations</Button>}
          {note && <p className="text-[13px] text-muted">{note}</p>}
        </div>
      </div>
    );
  }

  const listError = errors.variations?.message ?? errors.variations?.root?.message;

  return (
    <form
      noValidate
      onSubmit={handleSubmit(() => {
        clearErrors('root.server');
        setConfirming(true);
      })}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-medium text-text">
          Variations <Badge className="ml-1 font-mono">{flag.type}</Badge>
        </legend>
        {fields.map((field, index) => (
          <div
            key={field.id}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-start gap-2"
          >
            <Input
              aria-label={`Variation ${index + 1} key`}
              mono
              disabled={field.existing}
              error={errors.variations?.[index]?.key?.message}
              {...register(`variations.${index}.key`)}
            />
            <Input
              aria-label={`Variation ${index + 1} value`}
              mono
              error={errors.variations?.[index]?.value?.message}
              {...register(`variations.${index}.value`)}
            />
            <Button
              variant="ghost"
              aria-label={`Remove variation ${index + 1}`}
              disabled={fields.length <= 2}
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </div>
        ))}
        {listError && <p className="text-xs text-off-fg">{listError}</p>}
        <Button
          size="sm"
          className="w-fit"
          disabled={fields.length >= 20}
          onClick={() => append({ key: '', value: '', existing: false })}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add variation
        </Button>
        <p className="text-xs text-muted">
          Existing keys cannot be renamed. A variation that a target, rule, default or off setting
          uses cannot be removed.
        </p>
      </fieldset>
      {errors.root?.server && (
        <div
          role="alert"
          className="rounded-md border border-off/40 bg-off/10 px-3 py-2 text-[13px] text-off-fg"
        >
          <p>{errors.root.server.message}</p>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          onClick={() => {
            reset(toForm(flag));
            setEditing(false);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Review &amp; save
        </Button>
      </div>

      <CommentDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Save variations?"
        description="Variation changes apply to every environment of this flag at once."
        confirmLabel="Save variations"
        requireComment

        requiredLabel="Comment (required)"
        onSubmit={async (comment) => {
          const form = getValues('variations');
          await patch.mutateAsync({
            expectedVersion: flag.version,
            comment,
            variations: form.map(({ key, value }) => ({
              key,
              value: parseValue(flag.type, value),
            })),
          });
          toast({ tone: 'success', title: 'Variations saved', description: flag.key });
          setEditing(false);
        }}
        onError={(error) => {
          if (error.code === 'VERSION_CONFLICT') {
            queryClient.invalidateQueries({ queryKey: keys.flagDetail(projectId, flag.key) });
            setError('root.server', {
              type: 'server',
              message:
                'Someone else changed this flag first. It has been reloaded; review and save again.',
            });
            return true;
          }
          // Messages that name a field go under it; the rest (such as a variation still in use) go above the buttons.
          const unmapped = [];
          for (const { path, message } of error.details) {
            if (/^variations\.\d+\.(key|value)$/.test(path))
              setError(path, { type: 'server', message });
            else unmapped.push(message);
          }
          setError('root.server', {
            type: 'server',
            message: [error.message, ...unmapped].join(' '),
          });
          return true;
        }}
      />
    </form>
  );
}
