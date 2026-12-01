import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Eye, EyeOff } from 'lucide-react';
import { Brand } from '../components/brand.jsx';
import { ThemeToggle } from '../components/theme-toggle.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { forgotPassword, resetPassword } from '../services/auth-service.js';

const SENT_MESSAGE = 'If this email belongs to an active Diwan account, we\'ve sent it a reset code. Check your inbox.';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { clearSession } = useAuth();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('email');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Sprint 1 feedback: let the user see what they typed, like the login page
  const [shown, setShown] = useState({ password: false, confirmPassword: false });
  const toggleShown = (field) => setShown((current) => ({ ...current, [field]: !current[field] }));
  const revealButton = (field, label) => (
    <button type="button" className="icon-button" aria-label={`${shown[field] ? 'Hide' : 'Show'} ${label}`} aria-pressed={shown[field]} disabled={pending} onClick={() => toggleShown(field)}>
      {shown[field] ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
    </button>
  );
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [availableAt, setAvailableAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const emailRef = useRef(null);
  const codeRef = useRef(null);
  const remaining = Math.max(0, Math.ceil((availableAt - now) / 1000));

  useEffect(() => {
    if (!availableAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [availableAt]);

  function cooldown(seconds) {
    const time = Date.now();
    setNow(time);
    setAvailableAt(time + (Number(seconds) > 0 ? Number(seconds) : 60) * 1000);
  }

  function editEmail(value) {
    setEmail(value);
    setStep('email');
    setOtp(''); setPassword(''); setConfirmPassword('');
    setErrors({}); setError(''); setMessage(''); setAvailableAt(0);
  }

  async function sendCode(event) {
    event?.preventDefault();
    if (pendingRef.current || Date.now() < availableAt) return;
    if (!email.trim() || !emailRef.current.validity.valid) { setErrors({ email: 'Enter a valid email address.' }); return; }
    pendingRef.current = true; setPending(true); setError(''); setErrors({});
    try {
      const result = await forgotPassword(email.trim());
      cooldown(result.cooldownSeconds);
      setMessage(SENT_MESSAGE);
      setOtp(''); setPassword(''); setConfirmPassword('');
      setStep('reset');
      // The code field mounts when the first request succeeds.
      requestAnimationFrame(() => codeRef.current?.focus());
    } catch (failure) {
      if (failure.status === 429) cooldown(failure.retryAfterSeconds);
      setError(failure.message || 'The request could not be sent. Please try again.');
    } finally { pendingRef.current = false; setPending(false); }
  }

  async function submitReset(event) {
    event.preventDefault();
    if (pendingRef.current) return;
    const nextErrors = {};
    if (!/^\d{6}$/.test(otp)) nextErrors.otp = 'Enter the six-digit code.';
    if (password.length < 8) nextErrors.password = 'Use at least 8 characters.';
    if (password !== confirmPassword) nextErrors.confirmPassword = 'Passwords must match.';
    setErrors(nextErrors); setError('');
    if (Object.keys(nextErrors).length) return;
    pendingRef.current = true; setPending(true);
    try {
      await resetPassword(email.trim(), otp, password);
      clearSession();
      setOtp(''); setPassword(''); setConfirmPassword('');
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (failure) { setError(failure.message || 'Your password could not be reset. Please try again.'); }
    finally { pendingRef.current = false; setPending(false); }
  }

  const fieldProps = (name) => ({ 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `reset-${name}-error` : undefined });
  const fieldError = (name) => errors[name] && <p className="auth-field-error" id={`reset-${name}-error`}>{errors[name]}</p>;

  return <main className="login-layout">
    <section className="login-story" aria-label="About Diwan">
      <Brand />
      <div className="login-story-content"><span className="login-edition">UNIVERSITY LIFE, SIMPLIFIED</span><h1>A fresh start.<br /><em>Back on your path.</em></h1><p>Reset your password securely to return to your academic workspace.</p><div className="academic-illustration" aria-hidden="true"><span className="illustration-line" /><div className="illustration-book"><BookOpen size={58} strokeWidth={1} /></div><span className="illustration-label">LEARN. PLAN. MOVE FORWARD.</span></div></div>
      <div className="login-story-footer"><span>DIWAN / ACADEMIC WORKSPACE</span></div>
    </section>
    <section className="login-form-section" aria-labelledby="reset-heading"><ThemeToggle className="login-theme-toggle" /><div className="login-form-wrap">
      <p className="eyebrow">Account recovery</p><h2 id="reset-heading">{step === 'email' ? 'Forgot your password?' : 'Set a new password'}</h2>
      <p className="page-description">{step === 'email' ? 'Enter your GUC email to request a six-digit reset code.' : 'Enter the code from your email and choose a new password. The code expires after 10 minutes and stops working after 5 wrong tries.'}</p>
      {message && <p className="notice" role="status">{message}</p>}
      <form className="login-form" noValidate onSubmit={step === 'email' ? sendCode : submitReset}>
        <div><label htmlFor="reset-email">GUC email</label><input ref={emailRef} id="reset-email" type="email" autoComplete="username" required value={email} disabled={pending} onChange={(event) => editEmail(event.target.value)} {...fieldProps('email')} />{fieldError('email')}</div>
        {step === 'reset' && <>
          <div><label htmlFor="reset-otp">Reset code</label><input ref={codeRef} id="reset-otp" className="auth-code" type="text" autoComplete="one-time-code" maxLength={6} value={otp} disabled={pending} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} {...fieldProps('otp')} />{fieldError('otp')}</div>
          <div><label htmlFor="reset-password">New password</label><div className="password-input"><input id="reset-password" type={shown.password ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={password} disabled={pending} onChange={(event) => setPassword(event.target.value)} {...fieldProps('password')} />{revealButton('password', 'new password')}</div>{fieldError('password')}</div>
          <div><label htmlFor="reset-confirmPassword">Confirm new password</label><div className="password-input"><input id="reset-confirmPassword" type={shown.confirmPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} disabled={pending} onChange={(event) => setConfirmPassword(event.target.value)} {...fieldProps('confirmPassword')} />{revealButton('confirmPassword', 'confirmed password')}</div>{fieldError('confirmPassword')}</div>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary login-submit" type="submit" disabled={pending || (step === 'email' && remaining > 0)}>{pending ? 'Please wait...' : step === 'email' ? (remaining ? `Try again in ${remaining}s` : 'Send reset code') : 'Reset password'}</button>
        {step === 'reset' && <div className="auth-actions"><button className="button button-quiet" type="button" onClick={sendCode} disabled={pending || remaining > 0}>{remaining ? `Resend in ${remaining}s` : 'Resend code'}</button><span className="muted">Resending replaces the previous code.</span></div>}
      </form>
      <Link className="inline-link" to="/login">Back to sign in</Link>
    </div></section>
  </main>;
}
