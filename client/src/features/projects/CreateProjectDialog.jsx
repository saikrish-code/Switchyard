import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useCreateProject } from '../../api/projects.js';
import { Button, Dialog, Input } from '../../components/ui/index.js';
import { applyApiError } from '../../lib/forms.js';
import { SdkKeysPanel } from './SdkKeysPanel.jsx';

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name is required.')
    .max(100, 'Name must be at most 100 characters.'),
});

/**
 * Two steps in one dialog. First the name. Then, once the project exists, its SDK keys, shown once.
 * The keys step cannot be dismissed by a stray click or Escape: it can only be closed with the
 * button, so the keys are not lost to a misclick.
 */
export function CreateProjectDialog({ open, onOpenChange, onCreated }) {
  const create = useCreateProject();
  const [created, setCreated] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { name: '' } });

  function close() {
    onOpenChange(false);
    if (created) onCreated?.(created.project);
    // Reset after the exit animation has had time to run, so the dialog does not flash its first step.
    setTimeout(() => {
      setCreated(null);
      create.reset();
      reset();
    }, 250);
  }

  function onSubmit({ name }) {
    clearErrors('root.server');
    create.mutate(name, {
      onSuccess: setCreated,
      onError: (error) => applyApiError(error, setError, ['name']),
    });
  }

  if (created) {
    return (
      <Dialog
        open={open}
        onOpenChange={() => {}}
        dismissible={false}
        title={`${created.project.name} is ready`}
        description="Your SDK keys, one per environment."
        footer={
          <Button variant="primary" onClick={close}>
            I have saved my keys
          </Button>
        }
      >
        <SdkKeysPanel environments={created.environments} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Create project"
      description="A project holds flags, with a development and a production environment."
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Input label="Project name" autoFocus error={errors.name?.message} {...register('name')} />
        {errors.root?.server && (
          <p role="alert" className="text-xs text-off-fg">
            {errors.root.server.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" loading={create.isPending}>
            Create project
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
