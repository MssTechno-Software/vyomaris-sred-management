import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { LockKeyhole, Mail } from 'lucide-react';
import { DOCUMENTATION_STAGES, env } from '@/config';
import { Logo } from '@/components/layout/Brand';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useAuth } from '@/context/AuthContext';
import { authService } from '@/services';

export function LoginPage() {
  const { user, login } = useAuth();
  const { state } = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [isPending, setIsPending] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => { document.title = `Sign in | ${env.appName}`; }, []);
  if (user) return <Navigate to={state?.from ?? '/dashboard'} replace />;

  const requestReset = async () => {
    setIsPending(true);
    setError(null);
    const result = await authService.requestPasswordReset(values);
    if (result.ok) setNotice(result.message); else setError(result.error);
    setIsPending(false);
  };
  const signIn = async (credentials) => {
    setIsPending(true);
    setError(null);
    const result = await login(credentials);
    if (!result.ok) {
      setError(result.error);
      setIsPending(false);
    }
  };
  const set = (name) => (value) => setValues((current) => ({ ...current, [name]: value }));

  return (
    <main className="login">
      <section className="login-cover">
        <span className="login-brand"><Logo /></span>
        <h1>Every client file, complete before it is due.</h1>
        <ol className="login-binder" aria-label="The five stages of a project">
          {DOCUMENTATION_STAGES.map((stage) => (
            <li key={stage.key} style={{ '--i': stage.position - 1 }}><span>{stage.label}</span></li>
          ))}
        </ol>
      </section>
      <section className="login-desk">
        <div className="login-sheet">
          <h2 className="login-tab">Sign in</h2>
          <form noValidate onSubmit={(event) => { event.preventDefault(); signIn(values); }}>
            <p className="login-welcome"><strong>Welcome back</strong>Pick up your projects where you left them.</p>
            {error && !error.fields && <p className="form-error" role="alert">{error.message}</p>}
            {notice && <p role="status">{notice}</p>}
            <div className="login-field"><Mail size={18} aria-hidden />
              <Field label="Email" type="email" autoComplete="username" value={values.email} onChange={set('email')} error={error?.fields?.email} />
            </div>
            <div className="login-field"><LockKeyhole size={18} aria-hidden />
              <Field label="Password" type="password" autoComplete="current-password" value={values.password} onChange={set('password')} error={error?.fields?.password} />
            </div>
            <Button variant="primary" type="submit" isLoading={isPending}>{isPending ? 'Signing in…' : 'Sign in'}</Button>
            <button type="button" className="text-button" disabled={isPending} onClick={requestReset}>Forgot your password?</button>
          </form>
        </div>
      </section>
    </main>
  );
}
