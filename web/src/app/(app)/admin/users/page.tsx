"use client";

import clsx from "clsx";
import { Copy, MoreHorizontal, UserPlus } from "lucide-react";
import { type FormEvent, useState } from "react";
import useSWR from "swr";

import { useMe } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, Card, Field, PageTitle, SelectField, Spinner, RequiredNote } from "@/components/ui";
import { api, ApiError, fetcher, type Schemas } from "@/lib/api";

type User = Schemas["UserOut"];
type Tab = "platform" | "vendor";
type Action =
  | "disable"
  | "enable"
  | "reset-mfa"
  | "resend-invite"
  | "make-admin"
  | "make-super-admin"
  | "set-password"
  | "send-reset"
  | "view-password";
type Confirm = { user: User; action: Action } | null;
type PasswordOut = { password: string | null; readable: boolean; must_change?: boolean; note?: string | null };

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  vendor_owner: "Vendor owner",
  vendor_staff: "Vendor staff",
};
const CONFIRM_TEXT: Record<Action, { title: string; body: string; button: string }> = {
  "make-admin": {
    title: "Make Admin",
    body: "Day-to-day work only: vendors, products, ads and farmers (masked phones). No staff, passwords, rates, audit log or full phone / Aadhaar.",
    button: "Make Admin",
  },
  "make-super-admin": {
    title: "Make Super Admin",
    body: "Everything an Admin can do, plus staff accounts, passwords, rates, the audit log and full phone / Aadhaar.",
    button: "Make Super Admin",
  },
  "set-password": {
    title: "Set a password",
    body: "They're logged out everywhere. Leave the box empty to get an easy-to-read one. Share it with them yourself (call or WhatsApp).",
    button: "Set password",
  },
  "send-reset": {
    title: "Send reset link",
    body: "They get an email with a link to choose a new password themselves.",
    button: "Send link",
  },
  "view-password": {
    title: "View password",
    body: "Development only. Every look is written to the audit log.",
    button: "Show",
  },
  disable: { title: "Disable account", body: "They're logged out everywhere and can't log in until enabled again.", button: "Disable" },
  enable: { title: "Enable account", body: "They can log in again.", button: "Enable" },
  "reset-mfa": {
    title: "Reset authenticator",
    body: "Use this when someone lost their phone. First confirm it's really them (call them on their known number). They're logged out and set up the app again at next login.",
    button: "Reset authenticator",
  },
  "resend-invite": { title: "Send invite again", body: "A new set-password link is emailed; the old one stops working.", button: "Send again" },
};

export default function UsersPage() {
  const me = useMe();
  const canPasswords = me.permissions.includes("passwords.manage");
  const [tab, setTab] = useState<Tab>("platform");
  const { data: users, error, mutate } = useSWR<User[]>(`/users?user_type=${tab}`, fetcher);
  const [inviting, setInviting] = useState(false);
  const [form, setForm] = useState({ email: "", full_name: "", phone: "", role: "admin" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  // set / view password
  const [newPassword, setNewPassword] = useState("");
  const [temporary, setTemporary] = useState(true);
  const [shown, setShown] = useState<PasswordOut | null>(null);

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFields({});
    setFormError("");
    try {
      await api("/users", { body: { ...form, phone: form.phone || null } });
      await mutate();
      setNotice(`Invite sent to ${form.email}.`);
      setInviting(false);
      setForm({ email: "", full_name: "", phone: "", role: "admin" });
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setFormError(err.message);
      } else setFormError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  function open(user: User, action: Action) {
    setMenu(null);
    setProblem("");
    setShown(null);
    setNewPassword("");
    setTemporary(true);
    setConfirm({ user, action });
  }

  async function run() {
    if (!confirm) return;
    const { user, action } = confirm;
    setBusy(true);
    setProblem("");
    try {
      if (action === "make-admin" || action === "make-super-admin") {
        await api(`/users/${user.id}/role`, { method: "PUT", body: { role: action === "make-admin" ? "admin" : "super_admin" } });
      } else if (action === "set-password") {
        setShown(await api<PasswordOut>(`/users/${user.id}/password`, { body: { password: newPassword || null, temporary } }));
        await mutate();
        return; // keep the dialog open to show the password
      } else if (action === "view-password") {
        setShown(await api<PasswordOut>(`/users/${user.id}/password`));
        return;
      } else if (action === "send-reset") {
        await api(`/users/${user.id}/send-reset`, { method: "POST" });
        setNotice(`Reset link sent to ${user.email}.`);
      } else {
        await api(`/users/${user.id}/${action}`, { method: "POST" });
      }
      await mutate();
      if (action === "resend-invite") setNotice(`Invite sent again to ${user.email}.`);
      setConfirm(null);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle
        title="Users"
        subtitle="Staff: Super Admins (everything) and Admins (day-to-day work). Vendor accounts: the people who log in to the vendor portal."
        actions={
          tab === "platform" && (
            <Button onClick={() => setInviting(true)}>
              <UserPlus className="size-4" /> Invite staff
            </Button>
          )
        }
      />
      <div role="tablist" className="mb-4 flex gap-2">
        {(
          [
            ["platform", "Staff"],
            ["vendor", "Vendor accounts"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={clsx(
              "h-9 rounded-full px-4 text-sm font-semibold ring-1",
              tab === value ? "bg-brand-700 text-white ring-brand-700" : "bg-surface text-ink ring-line hover:bg-canvas",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {notice && (
        <div className="mb-4">
          <Alert kind="success">{notice}</Alert>
        </div>
      )}
      {error && <Alert kind="error">{error.message ?? "Couldn't load users."}</Alert>}
      {!users && !error && <Spinner />}
      {users && users.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No accounts yet.</p>
        </Card>
      )}
      {users && users.length > 0 && (
        <Card className="overflow-visible p-0">
          <ul className="divide-y divide-line">
            {users.map((u) => {
              const self = u.email === me.email;
              const staff = tab === "platform";
              const actions = [
                canPasswords && ("set-password" as const),
                canPasswords && u.status === "active" && ("send-reset" as const),
                canPasswords && ("view-password" as const),
                u.status === "invited" && ("resend-invite" as const),
                u.mfa_enabled && ("reset-mfa" as const),
                staff && !self && u.roles.includes("super_admin") && ("make-admin" as const),
                staff && !self && !u.roles.includes("super_admin") && ("make-super-admin" as const),
                !self && u.status !== "disabled" && ("disable" as const),
                u.status === "disabled" && ("enable" as const),
              ].filter(Boolean) as Action[];
              return (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="text-sm">
                    <p className="font-medium">
                      {u.full_name} {self && <span className="text-muted">(you)</span>}
                    </p>
                    <p className="text-muted">
                      {u.email}
                      {u.last_login_at && ` · last login ${new Date(u.last_login_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {u.roles.map((r) => (
                        <Badge key={r} tone={r === "super_admin" ? "brand" : "neutral"}>{ROLE_LABELS[r] ?? r}</Badge>
                      ))}
                      {u.status === "invited" && <Badge tone="warning">Invite not accepted</Badge>}
                      {u.status === "disabled" && <Badge tone="danger">Disabled</Badge>}
                    </div>
                  </div>
                  {actions.length > 0 && (
                    <div className="relative">
                      <Button variant="ghost" className="h-8 px-2" aria-label={`Actions for ${u.full_name}`} aria-expanded={menu === u.id} onClick={() => setMenu(menu === u.id ? null : u.id)}>
                        <MoreHorizontal className="size-4" />
                      </Button>
                      {menu === u.id && (
                        <div role="menu" className="absolute right-0 z-10 mt-1 w-56 rounded-md border border-line bg-surface py-1 shadow-lg">
                          {actions.map((a) => (
                            <button
                              key={a}
                              role="menuitem"
                              className={`block w-full px-3 py-2 text-left text-sm hover:bg-canvas ${a === "disable" ? "text-danger" : ""}`}
                              onClick={() => open(u, a)}
                            >
                              {CONFIRM_TEXT[a].title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Dialog open={inviting} onClose={() => setInviting(false)} title="Invite a staff user">
        <form onSubmit={invite} className="space-y-4">
          <RequiredNote />
          {formError && <Alert kind="error">{formError}</Alert>}
          <Field label="Full name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} error={fields.full_name} />
          <Field label="Work email" required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={fields.email} />
          <Field label="Mobile" optional type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={fields.phone} />
          <SelectField
            label="Role"
            required
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            options={[
              { value: "admin", label: "Admin: vendors, products, ads and farmers (day-to-day work)" },
              { value: "super_admin", label: "Super Admin: everything, including staff, passwords and the audit log" },
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setInviting(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!form.email || !form.full_name}>
              Send invite
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title={confirm ? CONFIRM_TEXT[confirm.action].title : ""}>
        <div className="space-y-4">
          <p className="text-sm">
            <strong>{confirm?.user.full_name}</strong> ({confirm?.user.email})
          </p>
          <p className="text-sm text-muted">{confirm && CONFIRM_TEXT[confirm.action].body}</p>
          {confirm?.action === "set-password" && !shown && (
            <div className="space-y-3">
              <Field label="New password" optional value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Empty: make one up" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-brand-600" checked={temporary} onChange={(e) => setTemporary(e.target.checked)} />
                They must choose their own at the next login
              </label>
            </div>
          )}
          {shown && (
            <div className="rounded-lg bg-canvas p-4 ring-1 ring-line">
              {shown.password ? (
                <div className="flex items-center justify-between gap-3">
                  <code className="select-all text-lg font-semibold">{shown.password}</code>
                  <Button variant="secondary" className="h-8 px-3" onClick={() => navigator.clipboard?.writeText(shown.password ?? "")}>
                    <Copy className="size-4" /> Copy
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted">{shown.note ?? "Not available."}</p>
              )}
              {shown.password && shown.must_change && (
                <p className="mt-2 text-micro text-muted">Temporary: they choose their own at the next login.</p>
              )}
            </div>
          )}
          {problem && <Alert kind="error">{problem}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {shown ? "Done" : "Cancel"}
            </Button>
            {!shown && (
              <Button variant={confirm?.action === "disable" ? "danger" : "primary"} loading={busy} onClick={run}>
                {confirm && CONFIRM_TEXT[confirm.action].button}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
