import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, qs, type AuditEvent, type Page, type UserOut } from '../api';
import { useAuth } from '../auth';
import { dateTime } from '../format';
import { Empty, ErrorNote, PageHead, Pager, Spinner } from '../ui';

// Mirrors ACTION_LABELS in server/app/routers/admin.py (for the filter).
const ACTIONS: [string, string][] = [
  ['login', 'Logged in'],
  ['login.failed', 'Wrong password'],
  ['password.change', 'Changed password'],
  ['scan', 'Scanned a card side'],
  ['record.create', 'Saved a card'],
  ['record.view', 'Opened a card'],
  ['record.edit', 'Corrected a card'],
  ['record.delete', 'Deleted a card'],
  ['records.export', 'Downloaded cards'],
  ['user.create', 'Added a user'],
  ['user.edit', 'Changed a user'],
  ['user.reset_password', 'Reset a password'],
  ['user.sign_out', 'Signed a user out'],
  ['access.role', "Changed a role's permission"],
  ['access.user', "Changed a user's permission"],
  ['switch', 'Turned a feature on/off'],
];

const TONE: Record<string, string> = {
  'login.failed': 'warn',
  'record.delete': 'bad',
  'records.export': 'warn',
  'user.reset_password': 'warn',
};

function chipValue(k: string, v: unknown): string {
  if (v === null || v === undefined) return k === 'allowed' ? 'default' : '—';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (Array.isArray(v)) return v.join(', ') || '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export default function Activity() {
  const { can } = useAuth();
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<AuditEvent> | null>(null);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const canOpen = can('records.view_all');

  const load = () => {
    setLoading(true);
    setError(null);
    api<Page<AuditEvent>>(`/admin/audit${qs({ action, actor, page })}`)
      .then(setData)
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  };
  useEffect(load, [action, actor, page]);

  useEffect(() => {
    if (!can('users.manage')) return;
    api<UserOut[]>('/admin/users')
      .then((us) => setPeople(us.map(({ id, name }) => ({ id, name }))))
      .catch(() => setPeople([]));
  }, []);

  return (
    <>
      <PageHead
        title="Activity log"
        sub="Who did what, and when (India time). Personal details are never written here."
        actions={
          <button className="btn btn-secondary" onClick={load}>
            Refresh
          </button>
        }
      />
      <div className="filters card">
        <label className="field">
          <span>What</span>
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Everything</option>
            {ACTIONS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {people.length > 0 && (
          <label className="field">
            <span>Who</span>
            <select
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <ErrorNote text={error} onClose={() => setError(null)} />
      {!data && loading && <Spinner />}
      {data && data.items.length === 0 && <Empty>Nothing in the log for this filter.</Empty>}
      {data && data.items.length > 0 && (
        <div className={`card table-card ${loading ? 'dim' : ''}`}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>What</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e, i) => (
                  <tr key={`${e.at}-${i}`}>
                    <td className="nowrap tnum">{dateTime(e.at)}</td>
                    <td>{e.actor ?? <span className="muted">Unknown</span>}</td>
                    <td>
                      <span className={`action action-${TONE[e.action] ?? 'plain'}`}>{e.label}</span>
                      {e.target_user && <div className="small muted">→ {e.target_user}</div>}
                    </td>
                    <td>
                      <div className="chips">
                        {Object.entries(e.detail).map(([k, v]) => (
                          <span key={k} className="chip">
                            <span className="chip-k">{k}</span>
                            <span className="chip-v">{chipValue(k, v)}</span>
                          </span>
                        ))}
                        {e.record_id && canOpen && (
                          <Link className="chip chip-link" to={`/records/${e.record_id}`}>
                            Open card →
                          </Link>
                        )}
                        {e.record_id && !canOpen && <span className="chip">card</span>}
                      </div>
                    </td>
                    <td className="mono small">{e.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pages={data.pages} total={data.total} unit={data.total === 1 ? 'entry' : 'entries'} onPage={setPage} />
        </div>
      )}
    </>
  );
}
