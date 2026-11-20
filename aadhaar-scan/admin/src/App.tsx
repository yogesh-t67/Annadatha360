import { useState } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { Spinner } from './ui';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import Dashboard from './pages/Dashboard';
import Records from './pages/Records';
import RecordDetail from './pages/RecordDetail';
import Staff from './pages/Staff';
import Access from './pages/Access';
import Activity from './pages/Activity';

export const NAV = [
  { to: '/dashboard', label: 'Dashboard', perm: 'records.view_all' },
  { to: '/records', label: 'Records', perm: 'records.view_all' },
  { to: '/staff', label: 'Staff', perm: 'users.manage' },
  { to: '/access', label: 'Access', perm: 'access.manage' },
  { to: '/activity', label: 'Activity log', perm: 'audit.view' },
];

function Guard({ perm, children }: { perm: string; children: JSX.Element }) {
  const { can } = useAuth();
  return can(perm) ? children : <NoAccess />;
}

function NoAccess() {
  return (
    <div className="empty">
      <h2>Nothing here for you</h2>
      <p>Your account doesn't have permission to see this page. Ask an admin if you need it.</p>
    </div>
  );
}

function Home() {
  const { can } = useAuth();
  const first = NAV.find((n) => can(n.perm));
  return first ? <Navigate to={first.to} replace /> : <NoAccess />;
}

function Layout() {
  const { me, logout, can } = useAuth();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => can(n.perm));
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            A
          </span>
          <span>
            <strong>Annadata Aadhaar Scan</strong>
            <small>Admin</small>
          </span>
        </div>
        <button className="icon-btn nav-toggle" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          ☰
        </button>
        <nav className={`nav ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          {items.map((n) => (
            <NavLink key={n.to} to={n.to}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <span className="who-name" title={me ? `@${me.username}` : undefined}>
            {me?.name}
            <small>{me?.role === 'admin' ? 'Admin' : 'Staff'}</small>
          </span>
          <button className="btn btn-secondary btn-sm" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  const { me, loading } = useAuth();
  if (loading) return <Spinner label="Opening…" />;
  if (!me) return <Login />;
  if (me.must_change_password) return <ChangePassword forced />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="dashboard" element={<Guard perm="records.view_all"><Dashboard /></Guard>} />
        <Route path="records" element={<Guard perm="records.view_all"><Records /></Guard>}>
          <Route path=":id" element={<RecordDetail />} />
        </Route>
        <Route path="staff" element={<Guard perm="users.manage"><Staff /></Guard>} />
        <Route path="access" element={<Guard perm="access.manage"><Access /></Guard>} />
        <Route path="activity" element={<Guard perm="audit.view"><Activity /></Guard>} />
        <Route path="password" element={<ChangePassword />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
