import { useSearchParams } from 'react-router-dom';
import { useLogin } from '../api/auth.js';
import { AuthForm } from '../features/auth/AuthForm.jsx';
import { loginSchema } from '../features/auth/credentials.js';

export function LoginPage() {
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
