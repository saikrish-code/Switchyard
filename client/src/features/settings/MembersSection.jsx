import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '../../api/auth.js';
import { useAddMember, useChangeMemberRole, useRemoveMember } from '../../api/projects.js';
import { Badge, Button, Card, Dialog, Input, Select, useToast } from '../../components/ui/index.js';
import { applyApiError } from '../../lib/forms.js';

const ROLES = [
  ['owner', 'Owner'],
  ['editor', 'Editor'],
  ['viewer', 'Viewer'],
];
const ROLE_HELP = 'Owners manage the project, editors change flags, viewers only read.';

const addSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  role: z.enum(['owner', 'editor', 'viewer']),
});

function AddMemberForm({ projectId }) {
  const add = useAddMember(projectId);
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(addSchema), defaultValues: { email: '', role: 'editor' } });

  function onSubmit(values) {
    clearErrors('root.server');
    add.mutate(values, {
      onSuccess: (member) => {
        reset();
        toast({ tone: 'success', title: 'Member added', description: member.email });
      },
      onError: (error) => applyApiError(error, setError, ['email', 'role']),
    });
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      className="flex flex-col gap-2 border-t border-border p-4"
    >
      <h3 className="text-[13px] font-semibold text-text">Add a member</h3>
      <div className="flex flex-wrap items-start gap-3">
        <Input
          label="Email"
          type="email"
          wrapperClassName="w-full max-w-xs"
          hint="They need an account already."
          error={errors.email?.message}
          {...register('email')}
        />
        <Select
          label="Role"
          wrapperClassName="w-36"
          error={errors.role?.message}
          {...register('role')}
        >
          {ROLES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="primary" className="mt-[22px]" loading={add.isPending}>
          Add member
        </Button>
      </div>
      <p className="text-xs text-muted">{ROLE_HELP}</p>
      {errors.root?.server && (
        <p role="alert" className="text-xs text-off-fg">
          {errors.root.server.message}
        </p>
      )}
    </form>
  );
}

function RemoveDialog({ projectId, member, onClose }) {
  const remove = useRemoveMember(projectId);
  const { toast } = useToast();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !remove.isPending && onClose()}
      title={`Remove ${member.email}?`}
      description="They lose access to this project on their next request. They can be added again later."
      footer={
        <>
          <Button onClick={onClose} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(
                { userId: member.userId },
                {
                  onSuccess: () => {
                    toast({ tone: 'success', title: 'Member removed', description: member.email });
                    onClose();
                  },
                },
              )
            }
          >
            Remove member
          </Button>
        </>
      }
    >
      {remove.error && (
        <p role="alert" className="text-[13px] text-off-fg">
          {remove.error.message}
        </p>
      )}
    </Dialog>
  );
}

/** Who is in the project and what they may do. Only an owner can add, change or remove. */
export function MembersSection({ project, isOwner }) {
  const { user } = useAuth();
  const change = useChangeMemberRole(project.id);
  const [removing, setRemoving] = useState(null);
  const { toast } = useToast();

  function changeRole(member, role) {
    change.mutate(
      { userId: member.userId, role },
      {
        onSuccess: () =>
          toast({
            tone: 'success',
            title: 'Role changed',
            description: `${member.email} is now ${role}`,
          }),
        // The list still shows the old role (it comes from the server), so nothing needs undoing here.
        onError: (error) =>
          toast({ tone: 'error', title: 'Could not change the role', description: error.message }),
      },
    );
  }

  return (
    <>
      <Card className="overflow-hidden">
        <ul aria-label="Members">
          {project.members.map((member) => (
            <li
              key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 first:border-t-0"
            >
              <span className="flex items-center gap-2 text-[13px] text-text">
                {member.email}
                {member.userId === user?.id && <Badge>You</Badge>}
              </span>
              {isOwner ? (
                <span className="flex items-center gap-2">
                  <Select
                    aria-label={`Role of ${member.email}`}
                    wrapperClassName="w-32"
                    value={member.role}
                    disabled={change.isPending}
                    onChange={(event) => changeRole(member, event.target.value)}
                  >
                    {ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${member.email}`}
                    onClick={() => setRemoving(member)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </span>
              ) : (
                <Badge className="capitalize">{member.role}</Badge>
              )}
            </li>
          ))}
        </ul>
        {isOwner && <AddMemberForm projectId={project.id} />}
      </Card>
      {removing && (
        <RemoveDialog projectId={project.id} member={removing} onClose={() => setRemoving(null)} />
      )}
    </>
  );
}
