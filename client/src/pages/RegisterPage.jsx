import { useSearchParams } from 'react-router-dom';
import { useRegister } from '../api/auth.js';
import { AuthForm } from '../features/auth/AuthForm.jsx';
import { registerSchema } from '../features/auth/credentials.js';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

export function RegisterPage() {
  useDocumentTitle('Create account');
  const register = useRegister();
  const [params] = useSearchParams();

  return (
    <AuthForm
      schema={registerSchema}
      mutation={register}
      title="Create your account"
      submitLabel="Create account"
      passwordAutocomplete="new-password"
      passwordHint="At least 8 characters."
      next={params.get('next')}
      footer={{ text: 'Already have an account?', linkText: 'Sign in', to: '/login' }}
    />
  );
}
