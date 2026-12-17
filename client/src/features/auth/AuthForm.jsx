import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button, Card, CardContent, Input } from '../../components/ui/index.js';
import { applyApiError } from '../../lib/forms.js';

const FIELDS = ['email', 'password'];

/**
 * The form shared by sign in and sign up. Validation runs in the browser first; whatever the API
 * rejects lands under the field it names, or above the button when it names none.
 * @param {{ schema: object, mutation: object, title: string, submitLabel: string, passwordAutocomplete: string, passwordHint?: string, footer: { text: string, linkText: string, to: string } }} props
 */
export function AuthForm({
  schema,
  mutation,
  title,
  submitLabel,
  passwordAutocomplete,
  passwordHint,
  footer,
  next,
}) {
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const onSubmit = (values) => {
    clearErrors('root.server');
    mutation.mutate(values, { onError: (error) => applyApiError(error, setError, FIELDS) });
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 py-5">
        <h2 className="text-base font-semibold text-text">{title}</h2>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            autoComplete="username"
            autoFocus
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Password"
            type="password"
            autoComplete={passwordAutocomplete}
            hint={passwordHint}
            error={errors.password?.message}
            {...register('password')}
          />
          {errors.root?.server && (
            <p
              role="alert"
              className="rounded-md border border-off/40 bg-off/10 px-3 py-2 text-[13px] text-off-fg"
            >
              {errors.root.server.message}
            </p>
          )}
          <Button type="submit" variant="primary" loading={mutation.isPending} className="h-9">
            {submitLabel}
          </Button>
        </form>
        <p className="text-center text-xs text-muted">
          {footer.text}{' '}
          <Link
            to={next ? `${footer.to}?next=${encodeURIComponent(next)}` : footer.to}
            className="font-medium text-accent underline underline-offset-2"
          >
            {footer.linkText}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
