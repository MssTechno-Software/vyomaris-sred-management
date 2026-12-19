import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import { env } from '@/config';
import { Logo } from '@/components/layout/Brand';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useServiceQuery } from '@/hooks/useService';
import { authService } from '@/services';

/** Where invitation and password reset emails lead. The link in the email has already signed the person in. */
export function SetPasswordPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useServiceQuery(['passwordSession'], authService.hasSession, { gcTime: 0 });
  const [values, setValues] = useState({ password: '', confirmation: '' });
  const [error, setError] = useState(null);
  const [isPending, setIsPending] = useState(false);
  useEffect(() => { document.title = `Choose a password | ${env.appName}`; }, []);

  const set = (name) => (value) => setValues((current) => ({ ...current, [name]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setIsPending(true);
    setError(null);
    const result = await authService.setPassword(values);
    if (!result.ok) {
      setError(result.error);
      setIsPending(false);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['access'] });
    navigate('/dashboard', { replace: true });
  };
  const field = (name, label) => (
    <div className="login-field"><LockKeyhole size={18} aria-hidden />
      <Field label={label} type="password" autoComplete="new-password" value={values[name]} onChange={set(name)} error={error?.fields?.[name]} />
    </div>
  );

  return (
    <main className="login">
      <section className="login-cover"><span className="login-brand"><Logo /></span><h1>Every client file, complete before it is due.</h1></section>
      <section className="login-desk">
        <div className="login-sheet">
          <h2 className="login-tab">Your password</h2>
          <form noValidate onSubmit={submit}>
            {session.data === false || session.isError ? (
              <p className="login-welcome"><strong>This link has expired</strong>Links work once, for a short time. Use “Forgot your password?” on the <Link to="/login">sign-in page</Link> to get a new one.</p>
            ) : (
              <>
                <p className="login-welcome"><strong>Choose a password</strong>Use at least 12 characters.</p>
                {error && !error.fields && <p className="form-error" role="alert">{error.message}</p>}
                {field('password', 'New password')}
                {field('confirmation', 'Repeat the password')}
                <Button variant="primary" type="submit" isLoading={isPending || session.isPending}>Save password</Button>
              </>
            )}
          </form>
        </div>
      </section>
    </main>
  );
}
