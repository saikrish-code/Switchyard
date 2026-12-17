import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useCreateFlag } from '../../api/flags.js';
import { Button, Dialog, Input, Select, useToast } from '../../components/ui/index.js';
import { applyApiError } from '../../lib/forms.js';

const FLAG_KEY = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const VARIATION_KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const TAG = /^[a-z0-9][a-z0-9-]{0,31}$/;

const TYPES = ['boolean', 'string', 'number', 'json'];
const LIFECYCLES = [
  ['release', 'Release (expected to live about 40 days)'],
  ['experiment', 'Experiment (about 90 days)'],
  ['ops', 'Ops (about 7 days)'],
  ['kill-switch', 'Kill switch (permanent)'],
];
const FIELDS = ['key', 'name', 'description', 'type', 'lifecycle', 'tags', 'variations'];

// Variation values are typed as text, so each type says what text is acceptable.
function valueProblem(type, text) {
  if (type === 'string') return text.length > 4096 ? 'Must be at most 4096 characters.' : null;
  if (type === 'number')
    return text.trim() !== '' && Number.isFinite(Number(text)) ? null : 'Enter a number.';
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? null : 'Must be a JSON object or array.';
  } catch {
    return 'Not valid JSON.';
  }
}

const schema = z
  .object({
    key: z
      .string()
      .regex(
        FLAG_KEY,
        'Use 2 to 64 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.',
      ),
    name: z
      .string()
      .trim()
      .min(1, 'Name is required.')
      .max(100, 'Name must be at most 100 characters.'),
    description: z.string().trim().max(500, 'Description must be at most 500 characters.'),
    type: z.enum(TYPES),
    lifecycle: z.enum(LIFECYCLES.map(([value]) => value)),
    tags: z.string(),
    variations: z.array(z.object({ key: z.string(), value: z.string() })),
  })
  .superRefine((form, ctx) => {
    const tags = parseTags(form.tags);
    if (tags.some((tag) => !TAG.test(tag))) {
      ctx.addIssue({
        code: 'custom',
        path: ['tags'],
        message: 'Tags use lowercase letters, digits and hyphens, up to 32 characters.',
      });
    }
    if (form.type === 'boolean') return;
    if (form.variations.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['variations'],
        message: 'A flag needs at least 2 variations.',
      });
    }
    const seen = new Set();
    form.variations.forEach((variation, index) => {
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
      const problem = valueProblem(form.type, variation.value);
      if (problem)
        ctx.addIssue({ code: 'custom', path: ['variations', index, 'value'], message: problem });
    });
  });

const parseTags = (text) => [
  ...new Set(
    text
      .split(/[\s,]+/)
      .map((tag) => tag.toLowerCase())
      .filter(Boolean),
  ),
];
const parseValue = (type, text) =>
  type === 'number' ? Number(text) : type === 'json' ? JSON.parse(text) : text;

const emptyVariation = () => ({ key: '', value: '' });
const DEFAULTS = {
  key: '',
  name: '',
  description: '',
  type: 'boolean',
  lifecycle: 'release',
  tags: '',
  variations: [emptyVariation(), emptyVariation()],
};

/** The request body the API expects, from the form's text fields. Boolean flags send no variations. */
export function toRequestBody(form) {
  const body = {
    key: form.key,
    name: form.name.trim(),
    description: form.description.trim(),
    type: form.type,
    lifecycle: form.lifecycle,
    tags: parseTags(form.tags),
  };
  if (form.type !== 'boolean') {
    body.variations = form.variations.map(({ key, value }) => ({
      key,
      value: parseValue(form.type, value),
    }));
  }
  return body;
}

export function CreateFlagDialog({ projectId, open, onOpenChange }) {
  const create = useCreateFlag(projectId);
  const { toast } = useToast();
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const { fields, append, remove } = useFieldArray({ control, name: 'variations' });
  const type = useWatch({ control, name: 'type' });

  // A fresh form each time the dialog opens, not whatever was left from the last attempt.
  useEffect(() => {
    if (open) {
      reset(DEFAULTS);
      create.reset();
    }
    // `create` changes identity on every render; only the opening matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  function onSubmit(form) {
    clearErrors('root.server');
    create.mutate(toRequestBody(form), {
      onSuccess: (flag) => {
        toast({
          tone: 'success',
          title: 'Flag created',
          description: `${flag.key} is off in every environment.`,
        });
        onOpenChange(false);
      },
      onError: (error) => applyApiError(error, setError, FIELDS),
    });
  }

  const variationError = errors.variations?.message ?? errors.variations?.root?.message;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Create flag"
      description="A new flag starts off in every environment. Turn it on from its targeting."
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" autoFocus error={errors.name?.message} {...register('name')} />
          <Input
            label="Key"
            mono
            hint="Used in code. Cannot be changed later."
            error={errors.key?.message}
            {...register('key')}
          />
        </div>
        <Input
          label="Description"
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Type"
            hint="Cannot be changed later."
            error={errors.type?.message}
            {...register('type')}
          >
            {TYPES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Select label="Lifecycle" error={errors.lifecycle?.message} {...register('lifecycle')}>
            {LIFECYCLES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <Input
          label="Tags"
          hint="Separate with commas or spaces."
          error={errors.tags?.message}
          {...register('tags')}
        />

        {type === 'boolean' ? (
          <p className="text-xs text-muted">
            Boolean flags get the variations true and false automatically.
          </p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-medium text-text">Variations</legend>
            {fields.map((field, index) => (
              <div key={field.id} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
                <Input
                  aria-label={`Variation ${index + 1} key`}
                  placeholder="key"
                  mono
                  error={errors.variations?.[index]?.key?.message}
                  {...register(`variations.${index}.key`)}
                />
                <Input
                  aria-label={`Variation ${index + 1} value`}
                  placeholder={type === 'json' ? '{"limit": 10}' : 'value'}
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
            {variationError && <p className="text-xs text-off-fg">{variationError}</p>}
            <Button size="sm" className="w-fit" onClick={() => append(emptyVariation())}>
              <Plus aria-hidden="true" className="size-3.5" />
              Add variation
            </Button>
          </fieldset>
        )}

        {errors.root?.server && (
          <p
            role="alert"
            className="rounded-md border border-off/40 bg-off/10 px-3 py-2 text-[13px] text-off-fg"
          >
            {errors.root.server.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" loading={create.isPending}>
            Create flag
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
