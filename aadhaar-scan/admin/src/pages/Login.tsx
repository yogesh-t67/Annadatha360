import { useEffect, useState, type FormEvent } from 'react';
import { errorText } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../ui';

export default function Login() {
  const { login, notice } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Log in · Aadhaar Scan Admin';
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(errorText(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand brand-lg">
          <span className="brand-mark" aria-hidden>
            A
          </span>
          <span>
            <strong>Annadata Aadhaar Scan</strong>
            <small>Admin website</small>
          </span>
        </div>
        <h1>Log in</h1>
        {notice && !error && <div className="note note-info">{notice}</div>}
        <ErrorNote text={error} />
        <label className="field">
          <span>Username</span>
          <input autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        <p className="muted small">For company staff only. Every action is recorded in the activity log.</p>
      </form>
    </div>
  );
}
