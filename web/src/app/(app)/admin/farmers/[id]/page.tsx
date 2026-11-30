"use client";

import { ArrowLeft, Ban, Check, LogOut, Pencil, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, Card, Field, SelectField, Spinner, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { ago, day, type FarmerDetail, LANGUAGE_NAMES, noLogin, phoneText, STATE_NAMES, telHref } from "@/lib/farmers";
import { loadCrops } from "@/lib/passport";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-muted">Not given</span>}</dd>
    </div>
  );
}

function Block({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </Card>
  );
}

const KIND_LABEL = { fertilizer: "Fertiliser", disease: "Disease / pest", photo: "Field photo" } as const;

/** One farmer: profile, farms, crop history with photos, diagnoses, orders, and what an admin can do for them. */
type Conversation = {
  memory: string;
  memory_updated_at: string | null;
  days: { day: string; summary: string; questions: number }[];
  recent: { role: string; content: string; created_at: string }[];
  diagnosis_photos: {
    diagnosis_id: number;
    taken_at: string;
    crop: string | null;
    issue: string | null;
    health_status: string | null;
    thumb_path: string;
    full_path: string;
    kb: number;
  }[];
};

/** What the farmer asked (as the assistant remembers it) and every Crop Diagnosis photo. Not shown to the farmer. */
function FarmerConversation({ id }: { id: string }) {
  const { data: c, error } = useSWR<Conversation>(`/admin/farmers/${id}/conversation`, fetcher);
  const [showRecent, setShowRecent] = useState(false);
  if (error) return null;
  if (!c) return null;
  const when = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return (
    <>
      <Block title="What the farmer asked">
        {c.memory ? (
          <div className="rounded-md bg-canvas p-3 text-sm ring-1 ring-line">
            <p className="text-micro font-semibold uppercase tracking-wide text-muted">
              Assistant&apos;s memory{c.memory_updated_at ? ` · updated ${when(c.memory_updated_at)}` : ""}
            </p>
            <p className="mt-1 whitespace-pre-line">{c.memory}</p>
          </div>
        ) : (
          <p className="text-sm text-muted">No summary yet (made every night from the day&apos;s questions).</p>
        )}
        {c.days.length > 0 && (
          <ul className="mt-3 divide-y divide-line text-sm">
            {c.days.map((d) => (
              <li key={d.day} className="py-2">
                <span className="font-medium">{when(d.day)}</span>
                <span className="text-muted"> · {d.questions} question{d.questions === 1 ? "" : "s"}</span>
                <p className="mt-0.5">{d.summary}</p>
              </li>
            ))}
          </ul>
        )}
        {c.recent.length > 0 && (
          <div className="mt-3">
            <button className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setShowRecent(!showRecent)}>
              {showRecent ? "Hide" : "Show"} the recent full questions and answers ({c.recent.length})
            </button>
            {showRecent && (
              <ul className="mt-2 space-y-2 text-sm">
                {c.recent.map((m, i) => (
                  <li key={i} className={m.role === "user" ? "font-medium" : "text-muted"}>
                    <span className="text-micro uppercase">{m.role === "user" ? "Farmer" : "Assistant"} · {when(m.created_at)}</span>
                    <p className="whitespace-pre-line">{m.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Block>
      <Block title={`Crop check photos (${c.diagnosis_photos.length})`}>
        {c.diagnosis_photos.length === 0 ? (
          <p className="text-sm text-muted">No Crop Diagnosis photos yet.</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {c.diagnosis_photos.map((p) => (
              <a key={p.diagnosis_id} href={p.full_path} target="_blank" rel="noreferrer" className="block w-32 overflow-hidden rounded-md ring-1 ring-line hover:ring-brand-600">
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo through our server */}
                <img src={p.thumb_path} alt={`Crop check ${when(p.taken_at)}`} loading="lazy" className="size-32 object-cover" />
                <span className="block px-2 py-1 text-micro">
                  {when(p.taken_at)} · {p.crop ?? "crop?"}
                  <br />
                  {p.health_status === "healthy" ? "Healthy" : (p.issue ?? p.health_status ?? "")} · {p.kb} KB
                </span>
              </a>
            ))}
          </div>
        )}
      </Block>
    </>
  );
}

/** Super Admin: set the farmer's app password (shown once) or, in development (DEV_SHOW_PASSWORDS), look it up. */
function FarmerPassword({ id }: { id: string }) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState<{ password: string | null; note?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function go(set: boolean) {
    setBusy(true);
    setProblem("");
    try {
      setShown(
        set
          ? await api(`/admin/farmers/${id}/password`, { body: { password: value || null } })
          : await api(`/admin/farmers/${id}/password`),
      );
      setValue("");
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block title="Password (app login)">
      <p className="mb-3 text-sm text-muted">
        Setting a password signs the farmer out of every phone. Viewing works in development only; every look is in
        the audit log.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <Field label="New password" optional value={value} onChange={(e) => setValue(e.target.value)} placeholder="Empty: make one up" />
        </div>
        <Button loading={busy} onClick={() => go(true)}>
          Set password
        </Button>
        <Button variant="secondary" loading={busy} onClick={() => go(false)}>
          View password
        </Button>
      </div>
      {shown && (
        <p className="mt-3 rounded-md bg-canvas px-3 py-2 text-sm ring-1 ring-line">
          {shown.password ? <code className="select-all text-base font-semibold">{shown.password}</code> : (shown.note ?? "Not available.")}
        </p>
      )}
      {problem && (
        <div className="mt-3">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
    </Block>
  );
}

export default function FarmerPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const { data: f, error, mutate } = useSWR<FarmerDetail>(`/admin/farmers/${id}`, fetcher);
  const [dialog, setDialog] = useState<"edit" | "block" | "signout" | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");

  const mayEdit = can(me, "farmers.edit");

  async function act(path: string, body?: unknown, done?: string) {
    setFailure("");
    try {
      const updated = await api<FarmerDetail>(`/admin/farmers/${id}${path}`, { method: "POST", body });
      await mutate(updated, { revalidate: false });
      setDialog(null);
      if (done) setNotice(done);
    } catch (e) {
      setFailure(e instanceof ApiError ? e.message : "Something went wrong.");
    }
  }

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load this farmer."}</Alert>;
  if (!f) return <Spinner />;

  return (
    <>
      <Link href="/admin/farmers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Farmers
      </Link>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-h1 font-bold">{f.name || "No name yet"}</h1>
            {f.blocked && <Badge tone="danger">Blocked</Badge>}
            {f.guest && <Badge>Guest</Badge>}
            {f.on_app ? <Badge tone="success">On the app</Badge> : <Badge tone="warning">Not on the app yet</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">
            {f.source === "import" ? "Added" : "Joined"} {day(f.joined)} · last seen {ago(f.last_seen)} · signed in on {f.signed_in_phones} phone
            {f.signed_in_phones === 1 ? "" : "s"}
          </p>
        </div>
        {mayEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setDialog("edit")}>
              <Pencil className="size-4" aria-hidden /> Edit
            </Button>
            <Button variant="secondary" onClick={() => setDialog("signout")} disabled={f.signed_in_phones === 0}>
              <LogOut className="size-4" aria-hidden /> Sign out of all phones
            </Button>
            {f.blocked ? (
              <Button variant="secondary" onClick={() => act("/unblock", undefined, "Unblocked. They can log in again.")}>
                <ShieldCheck className="size-4" aria-hidden /> Unblock
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setDialog("block")}>
                <Ban className="size-4" aria-hidden /> Block
              </Button>
            )}
          </div>
        )}
      </div>

      {notice && <Alert kind="success">{notice}</Alert>}
      {failure && !dialog && <Alert kind="error">{failure}</Alert>}
      {f.blocked && (
        <Alert kind="error">
          Blocked {f.blocked_at ? day(f.blocked_at) : ""}: {f.blocked_reason}
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Profile">
          <dl>
            <Row label="Phone">
              {f.guest ? (
                f.phone
              ) : noLogin(f.phone) ? (
                <span className="text-warning">{f.phone} (set the right number with Edit to give the app login)</span>
              ) : (
                <a href={telHref(f.phone)} className="tabular-nums text-brand-700 hover:underline">
                  {phoneText(f.phone)}
                </a>
              )}
            </Row>
            <Row label="Aadhaar">
              {f.aadhaar && (
                <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
                  {f.aadhaar}
                  {f.aadhaar_valid === false && <Badge tone="warning">Check: fails the check digit, probably mistyped</Badge>}
                </span>
              )}
            </Row>
            <Row label="Card no.">{f.card_number}</Row>
            <Row label="Family members">{f.family_members}</Row>
            <Row label="Main crop">{f.primary_crop}</Row>
            <Row label="Village">{f.village}</Row>
            <Row label="Mandal">{f.mandal}</Row>
            <Row label="District">{f.district}</Row>
            <Row label="State">{f.state ? (STATE_NAMES[f.state] ?? f.state) : null}</Row>
            <Row label="Village coordinator">
              {f.coordinator_name && (
                <>
                  {f.coordinator_name}
                  {f.coordinator_phone && (
                    <>
                      {" · "}
                      <a href={telHref(f.coordinator_phone)} className="tabular-nums text-brand-700 hover:underline">
                        {phoneText(f.coordinator_phone)}
                      </a>
                    </>
                  )}
                </>
              )}
            </Row>
            <Row label="On the app">
              {f.on_app ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <Check className="size-4" aria-hidden /> Yes · {LANGUAGE_NAMES[f.language] ?? f.language}
                </span>
              ) : (
                <span className="text-muted">Not yet</span>
              )}
            </Row>
            <Row label="Source">{f.source === "import" ? `Imported${f.imported_from ? ` from ${f.imported_from}` : ""}` : "Signed up in the app"}</Row>
          </dl>
        </Block>

        {can(me, "passwords.manage") && <FarmerPassword id={id} />}
        <FarmerConversation id={id} />

        <Block title={`Farms (${f.counts.farms})`}>
          {f.farms.length === 0 ? (
            <p className="text-sm text-muted">No farm added yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {f.farms.map((x) => (
                <li key={x.id} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="font-medium">{x.name || "Farm"}</span>
                  <span className="text-muted">{[x.crop, `${Number(x.acres)} acres`, x.stage].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["Diagnoses", f.counts.diagnoses],
                ["Orders", f.counts.orders],
                ["Ask chats", f.counts.chats],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-md bg-canvas py-2">
                <p className="font-display text-h2 font-bold tabular-nums">{n}</p>
                <p className="text-micro text-muted">{label}</p>
              </div>
            ))}
          </div>
        </Block>
      </div>

      {(f.problems || f.pesticide_company) && (
        <div className="mt-4">
          <Block title="From the Kisan Sabha list">
            <dl>
              <Row label="Problems reported">{f.problems && <span className="whitespace-pre-line">{f.problems}</span>}</Row>
              <Row label="Pesticide company">{f.pesticide_company}</Row>
            </dl>
          </Block>
        </div>
      )}

      <div className="mt-4">
        <Block title={`Crop history (${f.counts.crop_history})`}>
          {f.crop_history.length === 0 ? (
            <p className="text-sm text-muted">No photos or entries yet.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {f.crop_history.map((r) => (
                <li key={r.id} className="flex gap-3 rounded-md border border-line p-2">
                  {r.photos[0] ? (
                    <a href={`/api/erp/admin/farmers/${f.id}/photos/${r.photos[0].id}?size=full`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private photo through the API, not a static asset */}
                      <img
                        src={`/api/erp/admin/farmers/${f.id}/photos/${r.photos[0].id}?size=thumb`}
                        alt={r.name || KIND_LABEL[r.kind]}
                        className="size-20 shrink-0 rounded-sm object-cover"
                      />
                    </a>
                  ) : (
                    <div className="size-20 shrink-0 rounded-sm bg-gray100" />
                  )}
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{r.name || KIND_LABEL[r.kind]}</p>
                    <p className="text-micro text-muted">
                      {[KIND_LABEL[r.kind], r.crop?.name, day(r.happened_on)].filter(Boolean).join(" · ")}
                    </p>
                    {r.notes && <p className="mt-1 line-clamp-2 text-micro">{r.notes}</p>}
                    {r.photos.length > 1 && <p className="mt-1 text-micro text-muted">+{r.photos.length - 1} more photos</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Block title="Recent crop diagnoses">
          {f.diagnoses.length === 0 ? (
            <p className="text-sm text-muted">None yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {f.diagnoses.map((d) => (
                <li key={d.id} className="flex justify-between gap-3 py-2">
                  <span>{d.problem}</span>
                  <span className="shrink-0 text-muted">{[d.crop, day(d.at)].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>
        <Block title="Recent shop orders">
          {f.orders.length === 0 ? (
            <p className="text-sm text-muted">None yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {f.orders.map((o) => (
                <li key={o.id} className="flex justify-between gap-3 py-2">
                  <span>
                    #{o.id} · {o.items} item{o.items === 1 ? "" : "s"} · ₹{o.total_rupees.toLocaleString("en-IN")}
                  </span>
                  <span className="shrink-0 text-muted">
                    {o.status} · {day(o.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>

      <EditDialog
        key={dialog === "edit" ? "open" : "closed"}
        open={dialog === "edit"}
        farmer={f}
        onClose={() => setDialog(null)}
        onSaved={async (updated, movedPhone) => {
          await mutate(updated, { revalidate: false });
          setDialog(null);
          setNotice(movedPhone ? "Saved. The account is on the new number; the old phone was signed out." : "Saved.");
        }}
      />

      <Dialog open={dialog === "signout"} onClose={() => setDialog(null)} title="Sign out of all phones?">
        <p className="mb-4 text-sm text-muted">
          Use this when a phone is lost or stolen. Every phone logged into this account is logged out at once. The farmer can log in
          again with a code sent to their number.
        </p>
        {failure && <Alert kind="error">{failure}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Cancel
          </Button>
          <Button onClick={() => act("/sign-out", undefined, "Signed out of all phones.")}>Sign out</Button>
        </div>
      </Dialog>

      <BlockDialog open={dialog === "block"} onClose={() => setDialog(null)} onBlock={(reason) => act("/block", { reason }, "Blocked.")} error={failure} />
    </>
  );
}

function BlockDialog({ open, onClose, onBlock, error }: { open: boolean; onClose: () => void; onBlock: (reason: string) => void; error: string }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onClose={onClose} title="Block this farmer?">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onBlock(reason.trim());
        }}
        className="space-y-4"
      >
        <p className="text-sm text-muted">They are signed out at once and can&apos;t log in until you unblock them. Their data is kept.</p>
        <TextAreaField label="Reason" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={reason.trim().length < 3}>
            Block
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditDialog({
  open,
  farmer,
  onClose,
  onSaved,
}: {
  open: boolean;
  farmer: FarmerDetail;
  onClose: () => void;
  onSaved: (f: FarmerDetail, movedPhone: boolean) => void;
}) {
  const [form, setForm] = useState({
    name: farmer.name ?? "",
    village: farmer.village ?? "",
    mandal: farmer.mandal ?? "",
    district: farmer.district ?? "",
    state: farmer.state ?? "",
    language: farmer.language,
    phone: "",
    card_number: farmer.card_number ?? "",
    family_members: farmer.family_members != null ? String(farmer.family_members) : "",
    aadhaar: farmer.aadhaar ?? "",
    primary_crop_code: farmer.primary_crop_code ?? "",
    problems: farmer.problems ?? "",
    pesticide_company: farmer.pesticide_company ?? "",
  });
  const { data: crops = [] } = useSWR("rule-crops", loadCrops, { revalidateOnFocus: false });
  const cropOptions = crops.map((c) => ({ value: c.code, label: c.name }));
  if (farmer.primary_crop_code && !crops.some((c) => c.code === farmer.primary_crop_code)) {
    cropOptions.unshift({ value: farmer.primary_crop_code, label: farmer.primary_crop ?? farmer.primary_crop_code });
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const aadhaar = form.aadhaar.replace(/\D/g, "");
    if (aadhaar && aadhaar.length !== 12) {
      setSaving(false);
      setError("An Aadhaar number has 12 digits.");
      return;
    }
    const body: Record<string, string | number | null> = {
      name: form.name,
      village: form.village,
      mandal: form.mandal,
      district: form.district,
      language: form.language,
      card_number: form.card_number.trim(),
      family_members: form.family_members.trim() ? Number(form.family_members) : null,
      primary_crop_code: form.primary_crop_code,
      problems: form.problems,
      pesticide_company: form.pesticide_company,
    };
    // Only when it changed: every Aadhaar change is recorded in the audit log.
    if (aadhaar !== (farmer.aadhaar ?? "").replace(/\D/g, "")) body.aadhaar = aadhaar;
    if (form.state) body.state = form.state;
    if (form.phone.trim()) body.phone = form.phone.trim();
    try {
      const updated = await api<FarmerDetail>(`/admin/farmers/${farmer.id}`, { method: "PATCH", body });
      onSaved(updated, !!body.phone);
      setForm((f) => ({ ...f, phone: "" }));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.code === "phone_taken"
            ? "Another farmer already uses this number."
            : err.code === "card_taken"
              ? "Another farmer has this card number."
              : err.message
          : "Couldn't save.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Edit farmer" wide>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" value={form.name} onChange={set("name")} optional />
          <Field label="Card no." value={form.card_number} onChange={set("card_number")} optional />
          <Field
            label="Aadhaar"
            value={form.aadhaar}
            onChange={set("aadhaar")}
            optional
            inputMode="numeric"
            placeholder="12 digits"
            hint="Leave empty to remove it."
          />
          <Field label="Family members" type="number" min={1} max={30} value={form.family_members} onChange={set("family_members")} optional />
          <SelectField label="Main crop" value={form.primary_crop_code} onChange={set("primary_crop_code")} placeholder="None" options={cropOptions} optional />
          <Field label="Pesticide company" value={form.pesticide_company} onChange={set("pesticide_company")} optional />
        </div>
        <TextAreaField label="Problems reported" rows={2} value={form.problems} onChange={set("problems")} optional />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Village" value={form.village} onChange={set("village")} optional />
          <Field label="Mandal" value={form.mandal} onChange={set("mandal")} optional />
          <Field label="District" value={form.district} onChange={set("district")} optional />
          <SelectField
            label="State"
            value={form.state}
            onChange={set("state")}
            placeholder="Choose"
            options={[
              { value: "AP", label: "Andhra Pradesh" },
              { value: "TG", label: "Telangana" },
            ]}
            optional
          />
        </div>
        <SelectField
          label="App language"
          value={form.language}
          onChange={set("language")}
          options={[
            { value: "te", label: "Telugu" },
            { value: "en", label: "English" },
          ]}
        />
        {!farmer.guest && (
          <Field
            label="New phone number"
            optional
            inputMode="numeric"
            placeholder="10-digit mobile"
            value={form.phone}
            onChange={set("phone")}
            hint="Only if they lost their SIM. The account moves to this number and every phone is signed out."
          />
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
