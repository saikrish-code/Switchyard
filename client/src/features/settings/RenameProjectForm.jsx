import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useRenameProject } from '../../api/projects.js';
import { Button, Card, Input, useToast } from '../../components/ui/index.js';
import { applyApiError } from '../../lib/forms.js';

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name is required.')
    .max(100, 'Name must be at most 100 characters.'),
});

export function RenameProjectForm({ project, canEdit }) {
  const rename = useRenameProject(project.id);
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm({ resolver: zodResolver(schema), values: { name: project.name } });

  function onSubmit({ name }) {
    clearErrors('root.server');
    rename.mutate(name, {
      onSuccess: () => {
        reset({ name });
        toast({ tone: 'success', title: 'Project renamed', description: name });
      },
      onError: (error) => applyApiError(error, setError, ['name']),
    });
  }

  return (
    <Card className="p-4">
      <form
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="flex flex-wrap items-start gap-3"
      >
        <Input
          label="Project name"
          wrapperClassName="w-full max-w-sm"
          disabled={!canEdit}
          error={errors.name?.message}
          {...register('name')}
        />
        {canEdit && (
          <Button
            type="submit"
            variant="primary"
            className="mt-[22px]"
            disabled={!isDirty}
            loading={rename.isPending}
          >
            Save name
          </Button>
        )}
        {errors.root?.server && (
          <p role="alert" className="w-full text-xs text-off-fg">
            {errors.root.server.message}
          </p>
        )}
      </form>
    </Card>
  );
}
