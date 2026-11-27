import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../app.jsx';
import { AuthProvider, useAuth } from '../context/auth-context.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import TermFormPage from '../pages/term-form-page.jsx';
import { forgotPassword } from '../services/auth-service.js';

const admin = { _id: 'admin-id', fullName: 'Administrator', email: 'admin@example.com', role: 'admin' };
const student = { id: 'mongo-id', studentId: 'PUBLIC-ID', fullName: 'Test Student', email: 'student@example.com', studentType: 'Normal', accountStatus: 'Active' };
const validTerm = { academicYear: '2026/2027', season: 'Winter', termStart: '2026-09-01', termEnd: '2027-01-31', teachingStart: '2026-09-02', teachingEnd: '2027-01-20', advisingDeadline: '2026-09-15', swapDeadline: '2026-09-20' };
const json = (status, body, headers = {}) => Promise.resolve({ ok: status < 400, status, headers: new Headers(headers), json: async () => body });

function deferred() {
  let resolve, reject;
  const promise = new Promise((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
}

function AuthProbe() {
  const { user, status, sessionMessage, login, logout, clearSession } = useAuth();
  const [result, setResult] = useState('');
  return <>
    <output data-testid="auth-user">{user?.email || 'Signed out'}</output>
    <output data-testid="auth-status">{status}</output>
    <output data-testid="auth-message">{sessionMessage}</output>
    <output data-testid="login-result">{result}</output>
    <button onClick={() => login('login@example.com', 'password').then(() => setResult('Logged in'), (error) => setResult(error.name))}>Start login</button>
    <button onClick={logout}>Log out</button>
    <button onClick={clearSession}>Clear session</button>
  </>;
}

function dataRouter(element, path = '/') {
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function app(path, handler, account = admin) {
  const fetch = vi.fn((url, options = {}) => url === '/api/auth/me' ? json(account ? 200 : 401, account ? { user: account } : { message: 'No session' }) : handler(url, options));
  vi.stubGlobal('fetch', fetch);
  const router = dataRouter(<AuthProvider><App /></AuthProvider>, path);
  return { router, fetch };
}

function fillReset(code = '012345', password = 'new-password', confirmation = password) {
  fireEvent.change(screen.getByLabelText('Reset code'), { target: { value: code } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirmation } });
}

function fillTerm(values = validTerm) {
  for (const [name, value] of Object.entries(values)) fireEvent.change(document.getElementById(name), { target: { value } });
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));

describe('Session request ordering', () => {
  it.each(['reset', 'logout', 'expiry'])('does not restore a pending login superseded by %s', async (action) => {
    const signIn = deferred();
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/login') ? signIn.promise : url.endsWith('/me') ? json(401, { message: 'No session' }) : json(200, { message: 'Logged out' })));
    render(<AuthProvider><AuthProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('success'));
    fireEvent.click(screen.getByRole('button', { name: 'Start login' }));
    if (action === 'expiry') act(() => window.dispatchEvent(new Event('diwan:session-expired')));
    else await act(async () => fireEvent.click(screen.getByRole('button', { name: action === 'reset' ? 'Clear session' : 'Log out' })));
    await act(async () => signIn.resolve(await json(200, { user: admin })));
    expect(screen.getByTestId('login-result')).toHaveTextContent('AbortError');
    expect(screen.getByTestId('auth-user')).toHaveTextContent('Signed out');
    expect(screen.getByTestId('auth-status')).toHaveTextContent('success');
  });

  it.each(['bootstrap first', 'login first'])('reserves the login revision before awaiting: %s', async (order) => {
    const profile = deferred();
    const signIn = deferred();
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/me') ? profile.promise : signIn.promise));
    render(<AuthProvider><AuthProbe /></AuthProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Start login' }));
    if (order === 'bootstrap first') {
      await act(async () => profile.resolve(await json(200, { user: admin })));
      expect(screen.getByTestId('auth-user')).toHaveTextContent('Signed out');
    }
    await act(async () => signIn.resolve(await json(200, { user: { ...admin, email: 'login@example.com' } })));
    if (order === 'login first') await act(async () => profile.resolve(await json(200, { user: admin })));
    expect(screen.getByTestId('auth-user')).toHaveTextContent('login@example.com');
    expect(screen.getByTestId('login-result')).toHaveTextContent('Logged in');
  });

  it.each([200, 503])('ignores a superseded logout completion (%s) after a newer login', async (status) => {
    const signOut = deferred();
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/logout') ? signOut.promise : json(200, { user: admin })));
    render(<AuthProvider><AuthProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent(admin.email));
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(screen.getByTestId('auth-user')).toHaveTextContent('Signed out');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start login' })));
    await act(async () => signOut.resolve(await json(status, { message: 'Logout response' })));
    expect(screen.getByTestId('auth-user')).toHaveTextContent(admin.email);
    expect(screen.getByTestId('auth-message')).toBeEmptyDOMElement();
    expect(screen.getByTestId('auth-status')).toHaveTextContent('success');
  });

  it('preserves expiry state when an older logout and bootstrap finish later', async () => {
    const profile = deferred();
    const signOut = deferred();
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/me') ? profile.promise : signOut.promise));
    render(<AuthProvider><AuthProbe /></AuthProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    act(() => window.dispatchEvent(new Event('diwan:session-expired')));
    await act(async () => { profile.resolve(await json(200, { user: admin })); signOut.resolve(await json(200, { message: 'Logged out' })); });
    expect(screen.getByTestId('auth-user')).toHaveTextContent('Signed out');
    expect(screen.getByTestId('auth-message')).toHaveTextContent('Your session has expired.');
    expect(screen.getByTestId('auth-status')).toHaveTextContent('success');
  });

  it('keeps the real login page on sign-in when reset supersedes its pending submission', async () => {
    const signIn = deferred();
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/login') ? signIn.promise : json(401, { message: 'No session' })));
    const router = dataRouter(<AuthProvider><App /><AuthProbe /></AuthProvider>, '/login');
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: admin.email } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear session' }));
    await act(async () => signIn.resolve(await json(200, { user: admin })));
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { name: 'Sign in to Diwan' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Password recovery', () => {
  it('works despite an unrelated session network failure, preserves leading zeroes and returns to sign in without automatic login', async () => {
    const fetch = vi.fn((url) => url === '/api/auth/me' ? Promise.reject(new TypeError('Network unavailable')) : json(200, url.endsWith('forgot-password') ? { message: 'Neutral message', cooldownSeconds: 60 } : { message: 'Password reset' }));
    vi.stubGlobal('fetch', fetch);
    const router = dataRouter(<AuthProvider><App /></AuthProvider>, '/forgot-password');
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'student@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    expect(screen.getByRole('status')).toHaveTextContent('If this email belongs to an active Diwan account');
    expect(screen.getByLabelText('Reset code')).toHaveAttribute('autocomplete', 'one-time-code');
    fillReset();
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('status')).toHaveTextContent('Your password was reset');
    const reset = fetch.mock.calls.find(([url]) => url.endsWith('/reset-password'));
    expect(JSON.parse(reset[1].body)).toEqual({ email: 'student@example.com', otp: '012345', newPassword: 'new-password' });
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/login'))).toBe(false);
  });

  // Sprint 1 feedback: the new password can be shown while typing it
  it('shows and hides each new password field on its own', async () => {
    app('/forgot-password', () => json(200, { cooldownSeconds: 60 }), null);
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    fillReset();
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('New password')).toHaveValue('new-password');
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show confirmed password' }));
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide new password' }));
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');
  });

  it('validates code, length and confirmation, retaining all inputs after a bad code', async () => {
    const { fetch } = app('/forgot-password', (url) => url.endsWith('forgot-password') ? json(200, { cooldownSeconds: 60 }) : json(400, { message: 'Invalid or expired reset code.' }), null);
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    fillReset('123', 'short', 'different');
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByText('Enter the six-digit code.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByText('Passwords must match.')).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/reset-password'))).toHaveLength(0);
    fillReset();
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid or expired reset code.');
    expect(screen.getByLabelText('Reset code')).toHaveValue('012345');
    expect(screen.getByLabelText('New password')).toHaveValue('new-password');
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'another@example.com' } });
    expect(screen.queryByLabelText('Reset code')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    expect(screen.getByLabelText('Reset code')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
  });

  it('uses the server resend cooldown, retains inputs on 429 and clears them only when resend succeeds', async () => {
    vi.useFakeTimers();
    let requests = 0;
    const { fetch } = app('/forgot-password', () => {
      requests += 1;
      return requests === 2 ? json(429, { message: 'Please wait.', retryAfterSeconds: 12 }) : json(200, { cooldownSeconds: 60 });
    }, null);
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'test@example.com' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send reset code' })));
    expect(screen.getByRole('button', { name: 'Resend in 60s' })).toBeDisabled();
    fillReset();
    await act(async () => vi.advanceTimersByTime(60000));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resend code' })));
    expect(screen.getByRole('button', { name: 'Resend in 12s' })).toBeDisabled();
    expect(screen.getByLabelText('Reset code')).toHaveValue('012345');
    await act(async () => vi.advanceTimersByTime(12000));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resend code' })));
    expect(screen.getByLabelText('Reset code')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('forgot-password'))).toHaveLength(3);
  });

  it('preserves a failed request email and honors Retry-After when the response has no countdown body', async () => {
    app('/forgot-password', () => json(503, { message: 'Email service unavailable. Please retry.' }), null);
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'unknown@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('GUC email')).toHaveValue('unknown@example.com');
    vi.stubGlobal('fetch', vi.fn(() => json(429, { message: 'Please wait.' }, { 'Retry-After': '23' })));
    await expect(forgotPassword('unknown@example.com')).rejects.toMatchObject({ status: 429, retryAfterSeconds: 23 });
  });

  it('clears an authenticated local session after resetting rather than redirecting straight into the workspace', async () => {
    app('/forgot-password', () => json(200, { cooldownSeconds: 60 }));
    await act(async () => {});
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: admin.email } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    fillReset();
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
  });

  it('ignores a stale bootstrap response that arrives after a completed reset', async () => {
    let resolveProfile;
    vi.stubGlobal('fetch', vi.fn((url) => url === '/api/auth/me' ? new Promise((resolve) => { resolveProfile = resolve; }) : json(200, { cooldownSeconds: 60 })));
    const router = dataRouter(<AuthProvider><App /></AuthProvider>, '/forgot-password');
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    await screen.findByLabelText('Reset code');
    fillReset(); fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    await act(async () => resolveProfile(await json(200, { user: admin })));
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { name: 'Sign in to Diwan' })).toBeInTheDocument();
  });
});

describe('Shared confirmations', () => {
  it('focuses Cancel, handles Escape and restores the trigger focus', () => {
    function Example() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Open</button><ConfirmationDialog open={open} title="Delete?" confirmLabel="Delete" onCancel={() => setOpen(false)} onConfirm={vi.fn()}><p>Permanent action</p></ConfirmationDialog></>;
    }
    render(<Example />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus(); fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('prevents duplicate confirmation and closing while pending, retaining an error for retry', async () => {
    let reject;
    const confirm = vi.fn().mockImplementationOnce(() => new Promise((_resolve, failure) => { reject = failure; })).mockResolvedValue(undefined);
    const cancel = vi.fn();
    render(<ConfirmationDialog open title="Delete?" confirmLabel="Delete" onCancel={cancel} onConfirm={confirm}>Details</ConfirmationDialog>);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Please wait...' }));
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => reject(new Error('Still in use')));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Still in use');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
  });

  it.each(['admin', 'advisor', 'coordinator', 'student'])('confirms activation and deactivation for the %s role while preserving filters', async (role) => {
    let account = { id: `account-${role}`, role, fullName: `Test ${role}`, email: `${role}@example.com`, isActive: true, studentType: 'Normal' };
    const { fetch } = app('/user-accounts', (url, options) => {
      if (options.method === 'PATCH') { account = { ...account, ...JSON.parse(options.body) }; return json(200, { user: account }); }
      return json(200, { users: [{ ...account }] });
    });
    await screen.findByRole('heading', { name: 'User accounts' });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: role } });
    fireEvent.click(await screen.findByRole('button', { name: `Deactivate ${account.fullName}` }));
    expect(screen.getByRole('dialog')).toHaveTextContent(account.email);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetch.mock.calls.some(([, options]) => options.method === 'PATCH')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: `Deactivate ${account.fullName}` }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate account' }));
    fireEvent.click(await screen.findByRole('button', { name: `Activate ${account.fullName}` }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Activate account' }));
    await waitFor(() => expect(fetch.mock.calls.filter(([, options]) => options.method === 'PATCH')).toHaveLength(2));
    expect(fetch.mock.calls.filter(([, options]) => options.method === 'PATCH').map(([, options]) => JSON.parse(options.body))).toEqual([{ isActive: false }, { isActive: true }]);
    expect(screen.getByLabelText('Role')).toHaveValue(role);
    fireEvent.click(screen.getByRole('button', { name: /Remove Role filter/ }));
    expect(screen.getByLabelText('Role')).toHaveValue('all');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('keeps status failures inside the student popup, retries using Mongo ID and retains the results URL', async () => {
    let patches = 0;
    let record = { ...student };
    const { fetch } = app('/students/PUBLIC-ID?returnTo=%2Fstudents%3Fmajor%3DMET%26page%3D2', (url, options) => {
      if (options.method === 'PATCH') { patches += 1; if (patches > 1) record = { ...record, accountStatus: 'Inactive' }; return json(patches === 1 ? 409 : 200, { message: patches === 1 ? 'Account protected' : 'Updated' }); }
      if (url.startsWith('/api/semester-gpas/')) return json(200, { student: record, items: [] });
      return json(200, { student: record, term: null });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate account' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account protected');
    expect(screen.getByRole('dialog')).toHaveTextContent('PUBLIC-ID');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate account' }));
    await screen.findByRole('button', { name: 'Activate account' });
    expect(fetch.mock.calls.filter(([, options]) => options.method === 'PATCH').every(([url]) => url === '/api/users/mongo-id/status')).toBe(true);
    expect(screen.getByRole('link', { name: 'Back to student results' }).getAttribute('href')).toContain('major=MET');
    expect(screen.getByRole('link', { name: 'Back to student results' }).getAttribute('href')).toContain('page=2');
  });

  it('never exposes account status controls to a coordinator', async () => {
    const { fetch } = app('/students/PUBLIC-ID', () => json(200, { student, term: null }), { ...admin, role: 'coordinator' });
    await screen.findByRole('heading', { name: 'Test Student' });
    expect(screen.queryByRole('button', { name: /activate account/i })).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([, options]) => options.method === 'PATCH')).toBe(false);
  });

  it('denies a non-administrator access to all-role account management without fetching accounts', async () => {
    const { fetch } = app('/user-accounts', () => json(200, { users: [] }), { ...admin, role: 'advisor' });
    await screen.findByRole('heading', { name: 'This page is not available to your role.' });
    expect(fetch.mock.calls.some(([url]) => url.startsWith('/api/users'))).toBe(false);
  });

  it('keeps all catalogue deletion blockers inside the modal without removing the course', async () => {
    const course = { id: 'course-id', code: 'CSEN 301', name: 'Data Structures', type: 'core', creditHours: 6, studyPlan: [], offeringSeasons: ['Winter'], prerequisites: [], requiredBy: [] };
    app('/catalogue/course-id', (_url, options) => options.method === 'DELETE' ? json(409, { code: 'COURSE_IN_USE', message: 'Course is in use.', details: [{ source: 'prerequisite', id: 'other-id', label: 'CSEN 401' }, { source: 'offering', id: 'offering-id', label: 'Winter 2026/2027' }] }) : json(200, { data: course }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete course' }));
    const alert = await screen.findByRole('alert');
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toBe(alert);
    expect(alert).toHaveTextContent('CSEN 401');
    expect(alert).toHaveTextContent('Winter 2026/2027');
    expect(screen.getByRole('heading', { name: 'CSEN 301 Data Structures' })).toBeInTheDocument();
  });
});

describe('Unsaved changes and term feedback', () => {
  it('blocks navigation and unloading while busy even if clean, offering only a way to stay', async () => {
    function Form() {
      const [busy, setBusy] = useState(true);
      return <><Link to="/elsewhere">Leave</Link><button onClick={() => setBusy(false)}>Finish save</button><UnsavedChangesGuard dirty={false} busy={busy} /></>;
    }
    const router = createMemoryRouter([{ path: '/form', element: <Form /> }, { path: '/elsewhere', element: <p>Elsewhere</p> }], { initialEntries: ['/form'] });
    render(<RouterProvider router={router} />);
    fireEvent.click(screen.getByRole('link', { name: 'Leave' }));
    expect(screen.getByRole('dialog', { name: 'Save in progress' })).toHaveTextContent('does not cancel a request already sent');
    expect(screen.queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeEnabled();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(router.state.location.pathname).toBe('/form');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Finish save' }));
    fireEvent.click(screen.getByRole('link', { name: 'Leave' }));
    await screen.findByText('Elsewhere');
  });

  it('prevents discarding a pending term save via cancel or browser back and navigates only to its saved destination', async () => {
    const save = deferred();
    vi.stubGlobal('fetch', vi.fn(() => save.promise));
    const router = createMemoryRouter([{ path: '/terms/new', element: <TermFormPage /> }, { path: '/terms', element: <p>Saved term list</p> }, { path: '/elsewhere', element: <p>Elsewhere</p> }], { initialEntries: ['/elsewhere', '/terms/new'] });
    render(<RouterProvider router={router} />);
    fillTerm(); fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    fireEvent.click(screen.getByRole('link', { name: 'Cancel', exact: true }));
    expect(screen.getByRole('dialog', { name: 'Save in progress' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(document.getElementById('academicYear')).toHaveValue('2026/2027');
    await act(async () => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/terms/new');
    expect(screen.getByRole('dialog', { name: 'Save in progress' })).toBeInTheDocument();
    await act(async () => save.resolve(await json(201, { data: { name: 'Winter 2026/2027' } })));
    expect(router.state.location.pathname).toBe('/terms');
    expect(screen.getByText('Saved term list')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('allows explicit discard only after a pending save fails, retaining its inputs and error', async () => {
    const save = deferred();
    vi.stubGlobal('fetch', vi.fn(() => save.promise));
    const router = createMemoryRouter([{ path: '/terms/new', element: <TermFormPage /> }, { path: '/terms', element: <p>Term list</p> }], { initialEntries: ['/terms/new'] });
    render(<RouterProvider router={router} />);
    fillTerm(); fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    fireEvent.click(screen.getByRole('link', { name: 'Cancel', exact: true }));
    await act(async () => save.resolve(await json(503, { message: 'Save failed.' })));
    expect(screen.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Save failed.');
    expect(document.getElementById('academicYear')).toHaveValue('2026/2027');
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByText('Term list');
  });

  it.each([201, 503])('ignores a late term save response (%s) after the form is externally unmounted', async (status) => {
    const save = deferred();
    vi.stubGlobal('fetch', vi.fn(() => save.promise));
    function Workspace() {
      const [show, setShow] = useState(true);
      return <><button onClick={() => setShow(false)}>Remove form</button>{show ? <TermFormPage /> : <p>Form removed</p>}</>;
    }
    const router = dataRouter(<Workspace />, '/terms/new');
    fillTerm(); fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove form' }));
    await act(async () => save.resolve(await json(status, status === 201 ? { data: { name: 'Winter 2026/2027' } } : { message: 'Save failed.' })));
    expect(router.state.location.pathname).toBe('/terms/new');
    expect(router.state.location.state).toBeNull();
    expect(screen.getByText('Form removed')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('blocks links and browser back, keeps input on cancel and permits explicit discard', async () => {
    const discard = vi.fn();
    function Form() {
      const [value, setValue] = useState('');
      return <><input aria-label="Value" value={value} onChange={(event) => setValue(event.target.value)} /><Link to="/elsewhere">Leave</Link><UnsavedChangesGuard dirty={Boolean(value)} onDiscard={discard} /></>;
    }
    const router = createMemoryRouter([{ path: '/form', element: <Form /> }, { path: '/elsewhere', element: <p>Elsewhere</p> }], { initialEntries: ['/elsewhere', '/form'] });
    render(<RouterProvider router={router} />);
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'unsaved' } });
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Leave' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Value')).toHaveValue('unsaved');
    await act(async () => router.navigate(-1));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByText('Elsewhere');
    expect(discard).toHaveBeenCalledTimes(1);
    const cleanUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);
  });

  it('revalidates dependent fields on blur without clearing unresolved errors or sending writes', () => {
    vi.stubGlobal('fetch', vi.fn());
    dataRouter(<TermFormPage />);
    fillTerm({ ...validTerm, termStart: '2027-03-01', termEnd: '2027-01-01', teachingStart: '2027-02-01' });
    fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    const end = document.getElementById('teachingEnd');
    expect(end).toHaveAttribute('aria-describedby', 'teachingEnd-error');
    expect(document.getElementById('teachingEnd-error')).toHaveTextContent('Teaching end must be after teaching start.');
    expect(document.getElementById('teachingEnd-error')).toHaveTextContent('Teaching end must be on or before term end.');
    fireEvent.change(document.getElementById('termEnd'), { target: { value: '2027-04-01' } });
    fireEvent.blur(document.getElementById('termEnd'));
    expect(document.getElementById('teachingEnd-error')).not.toHaveTextContent('Teaching end must be on or before term end.');
    expect(document.getElementById('teachingEnd-error')).toHaveTextContent('Teaching end must be after teaching start.');
    fireEvent.change(document.getElementById('teachingStart'), { target: { value: '2027-01-10' } });
    fireEvent.blur(document.getElementById('teachingStart'));
    expect(document.getElementById('teachingEnd-error')).toBeNull();
    expect(document.getElementById('teachingStart-error')).toHaveTextContent('Teaching start must be on or after term start.');
    expect(document.getElementById('termStart-error')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('groups server errors, retains conflict feedback on blur and marks changed dependencies for server recheck', async () => {
    const fetch = vi.fn(() => json(400, { message: 'Invalid term.', details: [{ path: 'termEnd', message: 'Term end must be after term start.' }, { path: 'termEnd', message: 'These dates overlap Spring 2026/2027.' }, { path: 'academicYear', message: 'Winter 2026/2027 already exists.' }] }));
    vi.stubGlobal('fetch', fetch);
    dataRouter(<TermFormPage />);
    fillTerm(); fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    await screen.findByText('Term end must be after term start.');
    expect(document.getElementById('termEnd-error')).toHaveTextContent('These dates overlap Spring 2026/2027.');
    fireEvent.blur(document.getElementById('termEnd'));
    expect(document.getElementById('termEnd-error')).not.toHaveTextContent('Term end must be after term start.');
    expect(document.getElementById('termEnd-error')).toHaveTextContent('These dates overlap');
    fireEvent.change(document.getElementById('termEnd'), { target: { value: '2027-02-01' } });
    fireEvent.blur(document.getElementById('termEnd'));
    expect(document.getElementById('termEnd-error')).toHaveTextContent('Values changed. Save to recheck with the server.');
    expect(document.getElementById('academicYear-error')).not.toHaveTextContent('Values changed');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retains inputs on a failed save and disables the guard before successful navigation', async () => {
    const fetch = vi.fn().mockImplementationOnce(() => json(503, { message: 'Try again later.' })).mockImplementationOnce(() => json(201, { data: { name: 'Winter 2026/2027' } }));
    vi.stubGlobal('fetch', fetch);
    const router = createMemoryRouter([{ path: '/terms/new', element: <TermFormPage /> }, { path: '/terms', element: <p>Term list</p> }], { initialEntries: ['/terms/new'] });
    render(<RouterProvider router={router} />);
    fillTerm(); fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again later.');
    expect(document.getElementById('academicYear')).toHaveValue('2026/2027');
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create term' }));
    await screen.findByText('Term list');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('initializes an edit once and treats its loaded values as clean', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, { data: { ...validTerm, name: 'Winter 2026/2027' } })));
    const router = createMemoryRouter([{ path: '/terms/:termId/edit', element: <TermFormPage /> }, { path: '/terms', element: <p>Term list</p> }], { initialEntries: ['/terms/term-id/edit'] });
    render(<RouterProvider router={router} />);
    await screen.findByDisplayValue('2026/2027');
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    await screen.findByText('Term list');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
