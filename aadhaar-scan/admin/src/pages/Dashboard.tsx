import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, type Stats } from '../api';
import { num, relative, shortDay } from '../format';
import { ErrorNote, PageHead, Spinner } from '../ui';

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<Stats>('/admin/stats')
      .then(setStats)
      .catch((e) => setError(errorText(e)));
  };
  useEffect(load, []);

  return (
    <>
      <PageHead
        title="Dashboard"
        sub="Days and times are India time."
        actions={
          <button className="btn btn-secondary" onClick={load}>
            Refresh
          </button>
        }
      />
      <ErrorNote text={error} />
      {!stats && !error && <Spinner />}
      {stats && <DashboardBody s={stats} />}
    </>
  );
}

function DashboardBody({ s }: { s: Stats }) {
  const qrTotal = s.verified + s.not_verified + s.no_qr;
  const pct = (n: number) => (qrTotal ? Math.round((n / qrTotal) * 100) : 0);
  return (
    <div className="dash">
      <section className="tiles">
        <Tile label="Cards saved, all time" value={s.total} />
        <Tile label="Today" value={s.today} />
        <Tile label="Last 7 days" value={s.week} />
      </section>

      <section className="card">
        <h2>UIDAI QR check</h2>
        <p className="muted small">Whether the QR on the back of each card carried a valid UIDAI signature.</p>
        <div className="qr-bar" role="img" aria-label={`Verified ${s.verified}, not verified ${s.not_verified}, no QR ${s.no_qr}`}>
          {qrTotal === 0 ? (
            <span className="qr-seg qr-empty" style={{ flex: 1 }} />
          ) : (
            <>
              {s.verified > 0 && <span className="qr-seg qr-good" style={{ flex: s.verified }} />}
              {s.not_verified > 0 && <span className="qr-seg qr-warn" style={{ flex: s.not_verified }} />}
              {s.no_qr > 0 && <span className="qr-seg qr-none" style={{ flex: s.no_qr }} />}
            </>
          )}
        </div>
        <div className="qr-legend">
          <Legend tone="good" label="Verified" n={s.verified} pct={pct(s.verified)} />
          <Legend tone="warn" label="Not verified" n={s.not_verified} pct={pct(s.not_verified)} />
          <Legend tone="none" label="No QR" n={s.no_qr} pct={pct(s.no_qr)} />
          <div className={`mismatch ${s.mismatches ? 'has' : ''}`}>
            <span className="mismatch-n tnum">{num(s.mismatches)}</span>
            <span>
              <strong>Card and QR disagree</strong>
              <small className="muted">The printed name, birth date, gender or number differs from the QR.</small>
            </span>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Cards saved per day</h2>
        <p className="muted small">The last 14 days.</p>
        <DayChart days={s.days} />
      </section>

      <section className="card">
        <h2>By staff member</h2>
        {s.staff.length === 0 ? (
          <p className="muted">No staff yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="num">Today</th>
                  <th className="num">Last 7 days</th>
                  <th className="num">Total</th>
                  <th>Last scan</th>
                </tr>
              </thead>
              <tbody>
                {s.staff.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.name} {!p.active && <span className="badge badge-muted">Switched off</span>}
                    </td>
                    <td className="num">{num(p.today)}</td>
                    <td className="num">{num(p.week)}</td>
                    <td className="num">
                      {p.total > 0 ? (
                        <Link to="/records" state={{ scannedBy: p.id }}>
                          {num(p.total)}
                        </Link>
                      ) : (
                        0
                      )}
                    </td>
                    <td>{relative(p.last_scan_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value tnum">{num(value)}</span>
    </div>
  );
}

function Legend({ tone, label, n, pct }: { tone: string; label: string; n: number; pct: number }) {
  return (
    <div className="legend-item">
      <span className={`dot qr-${tone}`} aria-hidden />
      <span>
        <strong className="tnum">{num(n)}</strong> {label}
        <small className="muted tnum"> · {pct}%</small>
      </span>
    </div>
  );
}

function DayChart({ days }: { days: { day: string; count: number }[] }) {
  const W = 960;
  const H = 240;
  const top = 22;
  const bottom = 40;
  const plotH = H - top - bottom;
  const max = Math.max(1, ...days.map((d) => d.count));
  const slot = W / Math.max(1, days.length);
  const barW = Math.min(30, slot * 0.6);
  const r = Math.min(4, barW / 2);

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cards saved on each of the last 14 days">
        <line x1={0} x2={W} y1={top + plotH} y2={top + plotH} className="chart-axis" />
        {days.map((d, i) => {
          const h = d.count ? Math.max(3, (d.count / max) * plotH) : 0;
          const x = i * slot + (slot - barW) / 2;
          const y = top + plotH - h;
          const { label, weekday } = shortDay(d.day);
          const isLast = i === days.length - 1;
          // Rounded top, square base on the axis.
          const path =
            h > 0
              ? `M${x},${top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${top + plotH} Z`
              : '';
          return (
            <g key={d.day} className="chart-col">
              <title>{`${weekday} ${label}: ${d.count.toLocaleString('en-IN')} card${d.count === 1 ? '' : 's'}`}</title>
              <rect x={i * slot} y={0} width={slot} height={H} className="chart-hit" />
              {path && <path d={path} className={`chart-bar ${isLast ? 'today' : ''}`} />}
              <text x={x + barW / 2} y={y - 6} className="chart-value" textAnchor="middle">
                {d.count.toLocaleString('en-IN')}
              </text>
              <text x={x + barW / 2} y={top + plotH + 16} className={`chart-label ${isLast ? 'strong' : ''}`} textAnchor="middle">
                {isLast ? 'Today' : weekday}
              </text>
              <text x={x + barW / 2} y={top + plotH + 30} className="chart-sub" textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
