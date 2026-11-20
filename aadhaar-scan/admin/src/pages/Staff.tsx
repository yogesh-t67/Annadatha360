import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText, type UserOut } from '../api';
import { useAuth } from '../auth';
import { dateOnly, num, relative } from '../format';
import { Dialog, ErrorNote, PageHead, Spinner, Switch } from '../ui';

type Editing = { mode: 'new' } | { mode: 'edit'; user: UserOut };

export default function Staff() {
  const { me, refresh } = useAuth();
  const [users, setUsers] = useState<UserOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirm, setConfirm] = useState<{ user: UserOut; kind: 'password' | 'signout' } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = () =>
    api<UserOut[]>('/admin/users')
      .then(setUsers)
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    void load();
  }, []);

  const replace = (u: UserOut) => setUsers((list) => (list ? list.map((x) => (x.id === u.id ? u : x)) : list));

  const toggleActive = async (u: UserOut, active: boolean) => {
    setError(null);
    try {
      replace(await api<UserOut>(`/admin/users/${u.id}`, 'PATCH', { active }));
      setFlash(active ? `${u.name} can log in again.` : `${u.name} is switched off and signed out everywhere.`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const active = users?.filter((u) => u.active).length ?? 0;

  return (
    <>
      <PageHead
        title="Staff"
        sub={users ? `${num(users.length)} accounts, ${num(active)} active` : undefined}
        actions={
          <button className="btn btn-primary" onClick={() => setEditing({ mode: 'new' })}>
            Add a person
          </button>
        }
      />
      <ErrorNote text={error} onClose={() => setError(null)} />
      {flash && (
        <div className="note note-good" role="status">
          <span>{flash}</span>
          <button className="note-close" onClick={() => setFlash(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      {!users && !error && <Spinner />}
      {users && (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Phone</th>
                  <th className="num">Scans</th>
                  <th>Last login</th>
                  <th>Active</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={u.active ? '' : 'inactive'}>
                    <td>
                      <strong>{u.name}</strong>
                      {u.id === me?.id && <span className="badge badge-muted">You</span>}
                      <div className="small muted">@{u.username}</div>
                    </td>
                    <td>
                      <span className={`badge ${u.role === 'admin' ? 'badge-accent' : 'badge-muted'}`}>{u.role === 'admin' ? 'Admin' : 'Staff'}</span>
                    </td>
                    <td className="tnum">{u.phone ?? '—'}</td>
                    <td className="num">{num(u.scans)}</td>
                    <td className="nowrap" title={u.created_at ? `Added ${dateOnly(u.created_at)}` : undefined}>
                      {relative(u.last_login_at)}
                    </td>
                    <td>
                      <Switch on={u.active} label={`${u.name} active`} onChange={(v) => toggleActive(u, v)} />
                    </td>
                    <td className="actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing({ mode: 'edit', user: u })}>
                        Edit
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setConfirm({ user: u, kind: 'password' })}>
                        Set password
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setConfirm({ user: u, kind: 'signout' })}>
                        Sign out everywhere
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <UserDialog
          editing={editing}
          onClose={() => setEditing(null)}
          onCreated={(u) => {
            setEditing(null);
            setUsers((list) => [...(list ?? []), u]);
            setFlash(`${u.name} is added. They log in with the username ${u.username} and the password you set.`);
          }}
          onSaved={(u) => {
            setEditing(null);
            replace(u);
            setFlash(`Saved ${u.name}.`);
            if (u.id === me?.id) void refresh();
          }}
        />
      )}

      {confirm && (
        <ConfirmDialog
          {...confirm}
          onClose={() => setConfirm(null)}
          onDone={(u, kind) => {
            setConfirm(null);
            replace(u);
            setFlash(
              kind === 'password'
                ? `${u.name}'s password is changed. They are signed out and log in with the new one.`
                : `${u.name} is signed out on every device.`,
            );
          }}
        />
      )}

    </>
  );
}

function UserDialog({
  editing,
  onClose,
  onCreated,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onCreated: (u: UserOut) => void;
  onSaved: (u: UserOut) => void;
}) {
  const u = editing.mode === 'edit' ? editing.user : null;
  const [name, setName] = useState(u?.name ?? '');
  const [username, setUsername] = useState(u?.username ?? '');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(u?.phone ?? '');
  const [role, setRole] = useState<'admin' | 'staff'>(u?.role ?? 'staff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!u) {
        onCreated(
          await api<UserOut>('/admin/users', 'POST', {
            name: name.trim(),
            username: username.trim(),
            password,
            phone: phone.trim() || null,
            role,
          }),
        );
      } else {
        const changes: Record<string, unknown> = {};
        if (name.trim() !== u.name) changes.name = name.trim();
        if (username.trim().toLowerCase() !== u.username) changes.username = username.trim();
        if ((phone.trim() || null) !== u.phone) changes.phone = phone.trim() || null;
        if (role !== u.role) changes.role = role;
        if (Object.keys(changes).length === 0) return onClose();
        onSaved(await api<UserOut>(`/admin/users/${u.id}`, 'PATCH', changes));
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={u ? `Edit ${u.name}` : 'Add a person'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorNote text={error} />
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </label>
        <label className="field">
          <span>Username (used to log in)</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
            required
            minLength={3}
            maxLength={40}
            pattern="[A-Za-z0-9._@\-]{3,40}"
            title="3 to 40 letters or numbers; . _ - @ also allowed"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. ravi"
          />
        </label>
        {!u && <PasswordField value={password} onChange={setPassword} />}
        <label className="field">
          <span>Mobile (optional)</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            inputMode="numeric"
            pattern="[6-9][0-9]{9}"
            title="10 digits, starting with 6, 7, 8 or 9"
            placeholder="10 digits"
          />
        </label>
        <fieldset className="field">
          <span>Role</span>
          <div className="segmented">
            {(['staff', 'admin'] as const).map((r) => (
              <label key={r} className={role === r ? 'on' : ''}>
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                {r === 'admin' ? 'Admin' : 'Staff'}
              </label>
            ))}
          </div>
          <small className="muted">
            {role === 'admin' ? 'Admins can use this website and see every card.' : 'Staff scan cards with the phone app.'}
            {u && role !== u.role && ' Changing the role signs them out everywhere.'}
          </small>
        </fieldset>
        <div className="row-btns">
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : u ? 'Save' : 'Add person'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(true);
  return (
    <label className="field">
      <span>Password</span>
      <div className="pw-row">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          maxLength={200}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
        />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow((v) => !v)}>
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      <small className="muted">Any password you choose. Give it to the person: they can't change it themselves.</small>
    </label>
  );
}

function ConfirmDialog({
  user,
  kind,
  onClose,
  onDone,
}: {
  user: UserOut;
  kind: 'password' | 'signout';
  onClose: () => void;
  onDone: (u: UserOut, kind: 'password' | 'signout') => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (kind === 'password') {
        onDone(await api<UserOut>(`/admin/users/${user.id}/password`, 'PUT', { password }), kind);
      } else {
        onDone(await api<UserOut>(`/admin/users/${user.id}/sign-out`, 'POST'), kind);
      }
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={kind === 'password' ? `New password for ${user.name}` : `Sign ${user.name} out everywhere?`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => go()} disabled={busy || (kind === 'password' && !password)}>
            {busy ? 'Working…' : kind === 'password' ? 'Set password' : 'Sign out everywhere'}
          </button>
        </>
      }
    >
      <ErrorNote text={error} />
      {kind === 'password' ? (
        <form onSubmit={go}>
          <p>
            Username: <strong>{user.username}</strong>. The old password stops working and they are signed out on every
            device.
          </p>
          <PasswordField value={password} onChange={setPassword} />
        </form>
      ) : (
        <p>They are signed out on every phone and browser and must log in again. Their password stays the same.</p>
      )}
    </Dialog>
  );
}
