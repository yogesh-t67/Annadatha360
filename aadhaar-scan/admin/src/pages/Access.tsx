import { useEffect, useState } from 'react';
import { api, errorText, type AccessState } from '../api';
import { useAuth } from '../auth';
import { ErrorNote, PageHead, Spinner, Switch } from '../ui';

const LOCKED_TIP = 'Admins always keep this, so nobody can be locked out.';

export default function Access() {
  const { refresh } = useAuth();
  const [state, setState] = useState<AccessState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // which control is saving
  const [userId, setUserId] = useState('');

  useEffect(() => {
    api<AccessState>('/admin/access')
      .then(setState)
      .catch((e) => setError(errorText(e)));
  }, []);

  // Every change returns the whole access state: re-render from it.
  const change = async (key: string, path: string, body: unknown) => {
    setBusy(key);
    setError(null);
    try {
      setState(await api<AccessState>(path, 'PUT', body));
      void refresh(); // my own permissions or switches may have changed
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  if (!state) {
    return (
      <>
        <PageHead title="Access" />
        <ErrorNote text={error} />
        {!error && <Spinner />}
      </>
    );
  }

  const user = state.users.find((u) => u.id === userId) ?? null;
  const userRole = user ? state.roles.find((r) => r.role === user.role) : null;

  return (
    <>
      <PageHead title="Access" sub="Turn features on or off for everyone, and decide who may do what. Changes take effect at once." />
      <ErrorNote text={error} onClose={() => setError(null)} />

      <section className="card">
        <h2>Feature switches</h2>
        <p className="muted small">These apply to everyone, whatever their permissions.</p>
        <ul className="switch-list">
          {state.switches.map((s) => (
            <li key={s.key}>
              <div>
                <strong>{s.label}</strong>
                <p className="muted small">{s.description}</p>
              </div>
              <div className="switch-cell">
                <span className={`state-text ${s.on ? 'on' : 'off'}`}>{s.on ? 'On' : 'Off'}</span>
                <Switch
                  on={s.on}
                  label={s.label}
                  disabled={busy === `sw:${s.key}`}
                  onChange={(on) => change(`sw:${s.key}`, `/admin/switches/${s.key}`, { on })}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Role permissions</h2>
        <p className="muted small">
          What every admin and every staff member may do. <span className="changed-dot" aria-hidden /> marks a setting changed from
          the built-in default.
        </p>
        <div className="table-wrap">
          <table className="table perm-table">
            <thead>
              <tr>
                <th>Permission</th>
                {state.roles.map((r) => (
                  <th key={r.role} className="center">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.permissions.map((p) => (
                <tr key={p.key}>
                  <td>
                    {p.label}
                    <div className="small muted mono">{p.key}</div>
                  </td>
                  {state.roles.map((r) => {
                    const on = r.allowed[p.key];
                    const changed = on !== r.defaults[p.key];
                    const locked = r.locked.includes(p.key);
                    const k = `role:${r.role}:${p.key}`;
                    return (
                      <td key={r.role} className="center">
                        <div className="perm-cell">
                          <Switch
                            on={on}
                            label={`${p.label} for ${r.label}`}
                            disabled={locked || busy === k}
                            title={locked ? LOCKED_TIP : undefined}
                            onChange={(v) => change(k, `/admin/access/roles/${r.role}/${p.key}`, { allowed: v })}
                          />
                          {locked ? (
                            <span className="lock" title={LOCKED_TIP} aria-label={LOCKED_TIP}>
                              🔒
                            </span>
                          ) : changed ? (
                            <button
                              className="link-btn small"
                              title={`Default for ${r.label}: ${r.defaults[p.key] ? 'on' : 'off'}`}
                              onClick={() => change(k, `/admin/access/roles/${r.role}/${p.key}`, { allowed: null })}
                            >
                              <span className="changed-dot" aria-hidden /> Reset
                            </button>
                          ) : (
                            <span className="perm-spacer" />
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">🔒 {LOCKED_TIP}</p>
      </section>

      <section className="card">
        <h2>Per-person permissions</h2>
        <p className="muted small">Give one person more or less than their role. Their own setting wins over the role.</p>
        <label className="field narrow-field">
          <span>Person</span>
          <select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Choose a person…</option>
            {state.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role === 'admin' ? 'Admin' : 'Staff'}){u.active ? '' : ' (switched off)'}
              </option>
            ))}
          </select>
        </label>
        {user && userRole && (
          <div className="table-wrap">
            <table className="table perm-table">
              <thead>
                <tr>
                  <th>Permission</th>
                  <th>Has it now</th>
                  <th>Setting for {user.name}</th>
                </tr>
              </thead>
              <tbody>
                {state.permissions.map((p) => {
                  const override = user.overrides[p.key];
                  const current = override === undefined ? 'default' : override ? 'on' : 'off';
                  const locked = user.locked.includes(p.key);
                  const k = `user:${user.id}:${p.key}`;
                  const set = (v: boolean | null) => change(k, `/admin/access/users/${user.id}/${p.key}`, { allowed: v });
                  return (
                    <tr key={p.key}>
                      <td>{p.label}</td>
                      <td>
                        <span className={`badge ${user.effective[p.key] ? 'badge-good' : 'badge-muted'}`}>
                          {user.effective[p.key] ? '✓ Yes' : 'No'}
                        </span>
                      </td>
                      <td>
                        {locked ? (
                          <span className="small muted" title={LOCKED_TIP}>
                            🔒 Always on for admins
                          </span>
                        ) : (
                          <div className={`segmented segmented-sm ${busy === k ? 'dim' : ''}`} role="radiogroup" aria-label={p.label}>
                            {(
                              [
                                ['default', `Role default (${userRole.allowed[p.key] ? 'on' : 'off'})`, null],
                                ['on', 'On', true],
                                ['off', 'Off', false],
                              ] as const
                            ).map(([key, label, value]) => (
                              <button
                                key={key}
                                type="button"
                                role="radio"
                                aria-checked={current === key}
                                className={current === key ? 'on' : ''}
                                disabled={busy === k}
                                onClick={() => current !== key && set(value)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
