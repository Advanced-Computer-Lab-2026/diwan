import { useState } from 'react';
import { ArrowRight, BookOpen, Check, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { Brand } from '../components/brand.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { demoAccounts, DEMO_PASSWORD } from '../services/demo-service.js';
import { ROLE_LABELS } from '../services/access.js';

export default function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setError('');
    setPending(true);
    try { await login(email, password); }
    catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }

  return (
    <main className="login-layout">
      <section className="login-story" aria-label="About Diwan">
        <Brand />
        <div className="login-story-content">
          <span className="login-edition">UNIVERSITY LIFE, SIMPLIFIED</span>
          <h1>Your next chapter.<br /><em>A clearer path.</em></h1>
          <p>One academic workspace for the people, courses and decisions that shape your university journey.</p>
          <div className="academic-illustration" aria-hidden="true"><span className="illustration-line" /><div className="illustration-book"><BookOpen size={58} strokeWidth={1} /></div><span className="illustration-label">LEARN. PLAN. MOVE FORWARD.</span><span className="illustration-circle" /></div>
        </div>
        <div className="login-story-footer"><span>DIWAN / ACADEMIC WORKSPACE</span><span>Winter 2026</span></div>
      </section>
      <section className="login-form-section" aria-labelledby="login-heading">
        <div className="login-form-wrap">
          <p className="eyebrow">Welcome to your workspace</p>
          <h2 id="login-heading">Sign in to Diwan</h2>
          <p className="page-description">Use your GUC email and password to continue.</p>
          <form onSubmit={handleSubmit} className="login-form">
            <div><label htmlFor="login-email">GUC email</label><input id="login-email" type="email" autoComplete="username" placeholder="your.name@student.guc.edu.eg" required value={email} disabled={pending} onChange={(event) => { setEmail(event.target.value); setSelectedId(''); }} /></div>
            <div><label htmlFor="login-password">Password</label><div className="password-input"><input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} disabled={pending} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="icon-button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary login-submit" type="submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spinner" />Signing in...</> : <>Sign in<ArrowRight size={18} aria-hidden="true" /></>}</button>
          </form>
          <div className="demo-account-section">
            <div className="demo-account-heading"><span>Choose an account</span></div>
            <p className="muted">Select a role to fill the form. Password: <code>{DEMO_PASSWORD}</code>.</p>
            <div className="demo-account-grid">{demoAccounts.map((account) => <button key={account.id} type="button" className={`demo-account${selectedId === account.id ? ' selected' : ''}`} disabled={pending} onClick={() => { setEmail(account.email); setPassword(DEMO_PASSWORD); setSelectedId(account.id); setError(''); }}>{ROLE_LABELS[account.role]}{selectedId === account.id && <Check size={14} aria-hidden="true" />}</button>)}</div>
          </div>
          <p className="muted login-no-signup">Accounts are pre-provisioned. There is no sign-up.</p>
        </div>
      </section>
    </main>
  );
}
