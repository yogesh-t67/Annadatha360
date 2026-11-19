import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, errorText, type RecordOut } from '../api';
import { dateTime } from '../format';
import { CopyButton, Dialog, ErrorNote, QrBadge, Spinner } from '../ui';
import type { RecordsOutlet } from './Records';

const SOURCE_LABELS: Record<string, string> = { qr: 'from QR', front: 'front', back: 'back', typed: 'typed' };

type EditKey = 'number' | 'name' | 'care_of' | 'dob' | 'gender' | 'address' | 'district' | 'state' | 'pincode' | 'mobile' | 'notes';

const FIELDS: { key: EditKey; label: string; long?: boolean }[] = [
  { key: 'name', label: 'Name' },
  { key: 'care_of', label: 'Father / guardian' },
  { key: 'dob', label: 'Date of birth' },
  { key: 'gender', label: 'Gender' },
  { key: 'mobile', label: 'Mobile' },
  { key: 'address', label: 'Address', long: true },
  { key: 'district', label: 'District' },
  { key: 'state', label: 'State' },
  { key: 'pincode', label: 'Pincode' },
  { key: 'notes', label: 'Notes', long: true },
];

export default function RecordDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { reload } = useOutletContext<RecordsOutlet>();
  const [rec, setRec] = useState<RecordOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    let alive = true;
    setRec(null);
    setError(null);
    setEditing(false);
    api<RecordOut>(`/records/${encodeURIComponent(id)}`)
      .then((r) => alive && setRec(r))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
      setRec(null); // nothing kept once the panel closes
    };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editing && !deleting && !zoom) navigate('/records');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navigate, editing, deleting, zoom]);

  const close = () => navigate('/records');

  return (
    <div className="drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="drawer" aria-label="Card details">
        <div className="drawer-head">
          <h2>{rec ? rec.name : 'Card'}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">
            ×
          </button>
        </div>
        <div className="drawer-body">
          <ErrorNote text={error} />
          {!rec && !error && <Spinner />}
          {rec && !editing && <View rec={rec} onZoom={setZoom} />}
          {rec && editing && (
            <EditForm
              rec={rec}
              onCancel={() => setEditing(false)}
              onSaved={(r) => {
                setRec(r);
                setEditing(false);
                reload();
              }}
            />
          )}
        </div>
        {rec && !editing && (rec.can_edit || rec.can_delete) && (
          <div className="drawer-foot">
            {rec.can_edit && (
              <button className="btn btn-primary" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
            {rec.can_delete && (
              <button className="btn btn-danger-ghost" onClick={() => setDeleting(true)}>
                Delete…
              </button>
            )}
          </div>
        )}
      </aside>

      {deleting && rec && (
        <DeleteDialog
          rec={rec}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            setDeleting(false);
            reload();
            close();
          }}
        />
      )}
      {zoom && (
        <Dialog title={zoom.alt} onClose={() => setZoom(null)} wide>
          <img className="zoomed" src={zoom.src} alt={zoom.alt} />
        </Dialog>
      )}
    </div>
  );
}

function Source({ rec, field }: { rec: RecordOut; field: string }) {
  const s = rec.sources[field];
  return s ? <span className={`src src-${s}`}>{SOURCE_LABELS[s] ?? s}</span> : null;
}

function View({ rec, onZoom }: { rec: RecordOut; onZoom: (z: { src: string; alt: string }) => void }) {
  return (
    <>
      <div className="id-block">
        {rec.photo ? (
          <img className="holder-photo" src={rec.photo} alt="Card holder (from the QR)" />
        ) : (
          <div className="holder-photo placeholder" aria-hidden>
            No photo
          </div>
        )}
        <div className="id-main">
          <span className="label">
            Aadhaar number <Source rec={rec} field="number" />
          </span>
          <div className="aadhaar-number tnum">{rec.number}</div>
          <CopyButton text={rec.number.replace(/\s/g, '')} label="Copy number" className="btn-sm" />
          <div className="id-badges">
            <QrBadge check={rec.qr_check} />
            {rec.qr_mismatch && <span className="badge badge-bad">! Card and QR disagree</span>}
          </div>
          {rec.qr_signed_by && <div className="small muted">QR signed by {rec.qr_signed_by}</div>}
        </div>
      </div>

      <dl className="details">
        {FIELDS.map((f) => {
          const value = rec[f.key];
          return (
            <div key={f.key} className={f.long ? 'wide' : ''}>
              <dt>
                {f.label} <Source rec={rec} field={f.key} />
              </dt>
              <dd className={value ? '' : 'muted'}>{value || '—'}</dd>
            </div>
          );
        })}
        <div>
          <dt>Scanned by</dt>
          <dd>{rec.scanned_by?.name ?? '—'}</dd>
        </div>
        <div>
          <dt>Saved</dt>
          <dd>{dateTime(rec.created_at)}</dd>
        </div>
        <div>
          <dt>Holder's consent</dt>
          <dd>{rec.consent_at ? dateTime(rec.consent_at) : 'Not asked'}</dd>
        </div>
        <div>
          <dt>Last changed</dt>
          <dd>{dateTime(rec.updated_at)}</dd>
        </div>
      </dl>

      <h3 className="section-title">Card photos</h3>
      {rec.front_image || rec.back_image ? (
        <div className="card-images">
          {[
            [rec.front_image, 'Front of the card'],
            [rec.back_image, 'Back of the card'],
          ].map(([src, alt]) =>
            src ? (
              <button key={alt} className="card-image" onClick={() => onZoom({ src, alt: alt! })}>
                <img src={src} alt={alt!} />
                <span>{alt}</span>
              </button>
            ) : (
              <div key={alt} className="card-image placeholder">
                <span>{alt}: not kept</span>
              </div>
            ),
          )}
        </div>
      ) : (
        <p className="muted small">No card photos were kept for this card.</p>
      )}
    </>
  );
}

function EditForm({ rec, onCancel, onSaved }: { rec: RecordOut; onCancel: () => void; onSaved: (r: RecordOut) => void }) {
  const initial: Record<EditKey, string> = {
    number: rec.number,
    name: rec.name,
    care_of: rec.care_of ?? '',
    dob: rec.dob ?? '',
    gender: rec.gender ?? '',
    address: rec.address ?? '',
    district: rec.district ?? '',
    state: rec.state ?? '',
    pincode: rec.pincode ?? '',
    mobile: rec.mobile ?? '',
    notes: rec.notes ?? '',
  };
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: EditKey, v: string) => setForm({ ...form, [k]: v });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const changes: Record<string, string | null> = {};
    (Object.keys(form) as EditKey[]).forEach((k) => {
      const now = form[k].trim();
      const before = initial[k].trim();
      if (k === 'number') {
        if (now.replace(/\s/g, '') !== before.replace(/\s/g, '')) changes.number = now.replace(/\s/g, '');
      } else if (now !== before) {
        changes[k] = now === '' && k !== 'name' ? null : now;
      }
    });
    if (Object.keys(changes).length === 0) return onCancel();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<RecordOut>(`/records/${encodeURIComponent(rec.id)}`, 'PATCH', changes));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="edit-form" onSubmit={submit}>
      <ErrorNote text={error} />
      <label className="field">
        <span>Aadhaar number</span>
        <input
          className="mono"
          value={form.number}
          onChange={(e) => set('number', e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          required
        />
      </label>
      <div className="form-grid">
        {FIELDS.map((f) =>
          f.key === 'gender' ? (
            <label key={f.key} className="field">
              <span>{f.label}</span>
              <select value={form.gender} onChange={(e) => set('gender', e.target.value)}>
                <option value="">Not given</option>
                <option>Male</option>
                <option>Female</option>
                <option>Transgender</option>
              </select>
            </label>
          ) : (
            <label key={f.key} className={`field ${f.long ? 'wide' : ''}`}>
              <span>{f.label}</span>
              {f.long ? (
                <textarea rows={3} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} />
              ) : (
                <input
                  value={form[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                  required={f.key === 'name'}
                  autoComplete="off"
                  placeholder={f.key === 'dob' ? 'DD-MM-YYYY or YYYY' : f.key === 'pincode' ? '6 digits' : f.key === 'mobile' ? '10 digits' : undefined}
                />
              )}
            </label>
          ),
        )}
      </div>
      <p className="muted small">Changed details are marked “typed”. The change is recorded in the activity log.</p>
      <div className="row-btns">
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteDialog({ rec, onClose, onDeleted }: { rec: RecordOut; onClose: () => void; onDeleted: () => void }) {
  const last4 = rec.number.replace(/\s/g, '').slice(-4);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = typed.trim() === last4;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api<void>(`/admin/records/${encodeURIComponent(rec.id)}`, 'DELETE');
      onDeleted();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Delete this card for good?" onClose={onClose}>
      <form onSubmit={submit}>
        <p>
          <strong>{rec.name}</strong>'s details and card photos will be deleted and can't be brought back. The activity log keeps
          only that it was deleted.
        </p>
        <ErrorNote text={error} />
        <label className="field">
          <span>Type the last 4 digits of the Aadhaar number to confirm</span>
          <input
            className="mono"
            value={typed}
            onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="XXXX"
          />
        </label>
        <div className="row-btns">
          <button className="btn btn-danger" disabled={!ok || busy}>
            {busy ? 'Deleting…' : 'Delete for good'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
