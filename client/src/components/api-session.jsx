import { useCallback, useEffect, useState } from 'react';
import { getApiUser, loginToApi } from '../services/auth-api.js';

// The shell login is the demo workspace. Catalogue and term writes use the seeded
// database accounts (passwordHash on the User model), which are a different sign-in.
export function ApiSession({ children }) {
  const [session, setSession] = useState({ status: 'loading', user: null });
  const [email, setEmail] = useState('mona.abdelrahman@guc.edu.eg');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await getApiUser();
      setSession({ status: 'ready', user: data.user });
    } catch {
      setSession({ status: 'signed-out', user: null });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const { data } = await loginToApi(email, password);
      setPassword('');
      setSession({ status: 'ready', user: data.user });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  if (session.status === 'loading') {
    return <div className="panel resource-state" role="status"><h2>Checking the database session</h2></div>;
  }

  if (!session.user) {
    return (
      <form className="panel api-session" onSubmit={handleSubmit}>
        <h2>Sign in to the database</h2>
        <p className="muted">
          The sidebar account is the demo workspace. Creating courses and terms uses a seeded database account.
          Administrator: <strong>mona.abdelrahman@guc.edu.eg</strong>. Password: the <code>SEED_PASSWORD</code> in server/.env (Diwan@2026 unless you changed it).
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="api-session-row">
          <div>
            <label htmlFor="api-email">GUC email</label>
            <input id="api-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
          </div>
          <div>
            <label htmlFor="api-password">Password</label>
            <input id="api-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
          </div>
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Signing in...' : 'Sign in'}</button>
        </div>
      </form>
    );
  }

  return children(session.user);
}
