import { useSearchParams } from 'react-router-dom';
import { useLogin } from '../api/auth.js';
import { AuthForm } from '../features/auth/AuthForm.jsx';
import { loginSchema } from '../features/auth/credentials.js';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const login = useLogin();
  const [params] = useSearchParams();

  return (
    <AuthForm
      schema={loginSchema}
      mutation={login}
      title="Sign in"
      submitLabel="Sign in"
      passwordAutocomplete="current-password"
      next={params.get('next')}
      footer={{ text: 'New to Switchyard?', linkText: 'Create an account', to: '/register' }}
    />
  );
}
