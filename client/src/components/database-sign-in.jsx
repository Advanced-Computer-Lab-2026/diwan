import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { signInToDatabase } from '../services/api-request.js';

// The sidebar login is the demo workspace. Pages that use the real API show this form
// when the API answers 401, then reload once the seeded database account is signed in.
export function DatabaseSignIn({ defaultEmail = '', roleLabel, onSignedIn }) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await signInToDatabase(email, password);
      setPassword('');
      onSignedIn();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="panel database-sign-in" onSubmit={handleSubmit}>
      <h2>Sign in to the database</h2>
      <p className="muted">
        This page uses the real database. Sign in with a seeded {roleLabel} account. The password is the
        {' '}<code>SEED_PASSWORD</code> in server/.env (Diwan@2026 unless you changed it).
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="advisor-form-row">
        <div className="advisor-form-field">
          <label htmlFor="database-email">GUC email</label>
          <input id="database-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
        </div>
        <div className="advisor-form-field">
          <label htmlFor="database-password">Password</label>
          <input id="database-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
        </div>
        <button className="button button-primary" type="submit" disabled={pending}>
          <LogIn size={16} aria-hidden="true" />
          {pending ? 'Signing in...' : 'Sign in'}
        </button>
      </div>
    </form>
  );
}
