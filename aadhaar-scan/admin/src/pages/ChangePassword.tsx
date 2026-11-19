import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorText } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../ui';

export default function ChangePassword({ forced }: { forced?: boolean }) {
  const { changePassword, logout, me } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = 'Change password · Aadhaar Scan Admin';
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== again) return setError("The two new passwords don't match.");
    if (next === current) return setError('Choose a password different from the current one.');
    setBusy(true);
    try {
      await changePassword(current, next);
      setDone(true);
      if (forced) navigate('/', { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <form className="auth-card" onSubmit={submit}>
      <h1>{forced ? 'Choose your own password' : 'Change password'}</h1>
      {forced && (
        <p className="muted">
          Hello {me?.name}. You logged in with a temporary password. Choose a new one to continue.
        </p>
      )}
      {done && !forced && <div className="note note-good">Password changed. Your other devices have been signed out.</div>}
      <ErrorNote text={error} />
      <label className="field">
        <span>{forced ? 'Temporary password' : 'Current password'}</span>
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
      </label>
      <label className="field">
        <span>New password</span>
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
      </label>
      <label className="field">
        <span>New password again</span>
        <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      </label>
      <p className="muted small">At least 8 characters, with letters and numbers. Changing it signs you out on every other device.</p>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Saving…' : 'Save new password'}
      </button>
      {forced && (
        <button type="button" className="btn btn-ghost btn-block" onClick={logout}>
          Log out instead
        </button>
      )}
    </form>
  );

  return forced ? <div className="auth-page">{form}</div> : <div className="narrow">{form}</div>;
}
