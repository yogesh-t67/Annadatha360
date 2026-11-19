import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, download, errorText, qs, type Page, type RecordSummary, type Stats } from '../api';
import { useAuth } from '../auth';
import { dateTime } from '../format';
import { Empty, ErrorNote, PageHead, Pager, QrBadge, Spinner } from '../ui';

export interface RecordsOutlet {
  reload: () => void;
}

interface Filters {
  q: string;
  scanned_by: string;
  since: string;
  until: string;
}

const EMPTY: Filters = { q: '', scanned_by: '', since: '', until: '' };

// Filters live in component state only, never in the address bar: the search can be a full Aadhaar number.
export default function Records() {
  const { can, me } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: openId } = useParams();
  const initialStaff = (location.state as { scannedBy?: string } | null)?.scannedBy ?? '';

  const [draft, setDraft] = useState<Filters>({ ...EMPTY, scanned_by: initialStaff });
  const [filters, setFilters] = useState<Filters>({ ...EMPTY, scanned_by: initialStaff });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<RecordSummary> | null>(null);
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const canExport = can('records.export') && Boolean(me?.switches.export);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api<Page<RecordSummary>>(`/admin/records${qs({ ...filters, page })}`)
      .then(setData)
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, [filters, page]);

  useEffect(load, [load]);

  useEffect(() => {
    api<Stats>('/admin/stats')
      .then((s) => setStaff(s.staff.map(({ id, name }) => ({ id, name }))))
      .catch(() => setStaff([]));
  }, []);

  const apply = (e?: FormEvent) => {
    e?.preventDefault();
    if (draft.since && draft.until && draft.since > draft.until) {
      setError('The "from" date is after the "to" date.');
      return;
    }
    setPage(1);
    setFilters({ ...draft, q: draft.q.trim() });
  };

  const clear = () => {
    setDraft(EMPTY);
    setPage(1);
    setFilters(EMPTY);
  };

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await download(`/admin/records/export.csv${qs({ ...filters })}`, 'aadhaar-scans.csv');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  };

  const filtered = filters.q || filters.scanned_by || filters.since || filters.until;

  return (
    <>
      <PageHead
        title="Records"
        sub="Every saved card. Open one to see the full details; each opening is recorded in the activity log."
        actions={
          canExport && (
            <button className="btn btn-secondary" onClick={exportCsv} disabled={exporting}>
              {exporting ? 'Preparing…' : filtered ? 'Download CSV (filtered)' : 'Download CSV'}
            </button>
          )
        }
      />

      <form className="filters card" onSubmit={apply}>
        <label className="field grow">
          <span>Search</span>
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Name, last 4 digits, or the full 12-digit number"
            value={draft.q}
            maxLength={80}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Scanned by</span>
          <select value={draft.scanned_by} onChange={(e) => setDraft({ ...draft, scanned_by: e.target.value })}>
            <option value="">Everyone</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>From</span>
          <input type="date" value={draft.since} onChange={(e) => setDraft({ ...draft, since: e.target.value })} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" value={draft.until} onChange={(e) => setDraft({ ...draft, until: e.target.value })} />
        </label>
        <div className="filter-btns">
          <button className="btn btn-primary">Search</button>
          {filtered && (
            <button type="button" className="btn btn-ghost" onClick={clear}>
              Clear
            </button>
          )}
        </div>
      </form>

      <ErrorNote text={error} onClose={() => setError(null)} />

      {!data && loading && <Spinner />}
      {data && data.items.length === 0 && (
        <Empty>{filtered ? 'No cards match these filters.' : 'No cards have been saved yet. They appear here as staff scan them.'}</Empty>
      )}
      {data && data.items.length > 0 && (
        <div className={`card table-card ${loading ? 'dim' : ''}`}>
          <div className="table-wrap">
            <table className="table table-click">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Aadhaar</th>
                  <th>District</th>
                  <th>QR check</th>
                  <th>Scanned by</th>
                  <th>Saved</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr
                    key={r.id}
                    className={r.id === openId ? 'selected' : ''}
                    tabIndex={0}
                    onClick={() => navigate(`/records/${r.id}`)}
                    onKeyDown={(e) => e.key === 'Enter' && navigate(`/records/${r.id}`)}
                  >
                    <td>
                      <strong>{r.name}</strong>
                      {r.qr_mismatch && (
                        <span className="badge badge-bad" title="The printed card disagrees with its own QR">
                          ! Mismatch
                        </span>
                      )}
                    </td>
                    <td className="mono">{r.masked_number}</td>
                    <td>{[r.district, r.state].filter(Boolean).join(', ') || '—'}</td>
                    <td>
                      <QrBadge check={r.qr_check} />
                    </td>
                    <td>{r.scanned_by?.name ?? '—'}</td>
                    <td className="nowrap">{dateTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pages={data.pages} total={data.total} unit={data.total === 1 ? 'card' : 'cards'} onPage={setPage} />
        </div>
      )}

      <Outlet context={{ reload: load } satisfies RecordsOutlet} />
    </>
  );
}
