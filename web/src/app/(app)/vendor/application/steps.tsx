"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";

import { DistrictPicker } from "@/components/district-picker";
import { DocumentField } from "@/components/document-field";
import { Alert, Badge, Button, Field, SelectField, RequiredNote } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import {
  BUSINESS_TYPE_LABELS,
  type DocumentRef,
  GROUP_LABELS,
  type Licence,
  STATE_NAMES,
  type Vendor,
  type VendorOptions,
} from "@/lib/vendor";

export type StepProps = {
  vendor: Vendor;
  options: VendorOptions;
  onSaved: (v: Vendor) => void;
  locked: boolean;
  /** Step-by-step mode: saving goes on to the next step; Back goes to the one before. */
  onNext?: () => void;
  onBack?: () => void;
  nextLabel?: string;
  backLabel?: string;
  /** Inside another card (the profile view): no title of its own. */
  compact?: boolean;
};

/** Shared save behaviour: busy state, field errors from the backend, a "Saved" note. */
function useSave(onSaved: (v: Vendor) => void, after?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  async function run(call: () => Promise<Vendor>) {
    setBusy(true);
    setError("");
    setFields({});
    setSaved(false);
    try {
      onSaved(await call());
      setSaved(true);
      after?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(err.message);
      } else setError("Couldn't reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fields, saved, run };
}

/**
 * The buttons under a step: Back on the left, the main action on the right. In a form the main action saves (and,
 * step by step, moves on); with `submit={false}` it just runs `onNext`.
 */
function StepActions({
  busy,
  saved,
  locked,
  onBack,
  backLabel = "Back",
  label,
  submit = true,
  onNext,
  disabled,
}: {
  busy?: boolean;
  saved?: boolean;
  locked?: boolean;
  onBack?: () => void;
  backLabel?: string;
  label: string;
  submit?: boolean;
  onNext?: () => void;
  disabled?: boolean;
}) {
  if (locked) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      {onBack ? (
        <Button type="button" variant="ghost" onClick={onBack}>
          {backLabel === "Back" && <ArrowLeft className="size-4" />} {backLabel}
        </Button>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-3">
        {saved && !busy && <span className="text-sm text-success">Saved</span>}
        <Button type={submit ? "submit" : "button"} onClick={submit ? undefined : onNext} loading={busy} disabled={disabled}>
          {label} {(label.includes("continue") || label === "Continue") && <ArrowRight className="size-4" />}
        </Button>
      </div>
    </div>
  );
}

/** The label for a step's main button. */
const saveLabel = (p: Pick<StepProps, "onNext" | "nextLabel">) => p.nextLabel ?? (p.onNext ? "Save and continue" : "Save");

function Section({ title, intro, compact, children }: { title: string; intro?: ReactNode; compact?: boolean; children: ReactNode }) {
  return (
    <div className="space-y-6">
      {!compact && (
        <div>
          <h2 className="text-xl font-semibold">{title}</h2>
          {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
        </div>
      )}
      {children}
    </div>
  );
}

/** A titled part of a long form (Who you are, Address…). */
function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-4 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {hint && <p className="mt-0.5 text-micro text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

// ---------- 1. Business details ----------

export function BusinessStep({ vendor, options, onSaved, locked, onNext, onBack, nextLabel }: StepProps) {
  const [f, setF] = useState({
    kind: "business" as const,
    trade_name: vendor.trade_name,
    legal_name: vendor.legal_name ?? "",
    business_type: vendor.business_type && vendor.business_type !== "individual" ? vendor.business_type : "",
    gstin: vendor.gstin ?? "",
    pan: vendor.pan ?? "",
    address_line: vendor.address_line ?? "",
    district_code: vendor.district_code ?? "",
    pincode: vendor.pincode ?? "",
    is_manufacturer: vendor.is_manufacturer ?? false,
    factory_address_line: vendor.factory_address_line ?? "",
    factory_district_code: vendor.factory_district_code ?? "",
    factory_pincode: vendor.factory_pincode ?? "",
    contact_phone: vendor.contact_phone ?? "",
    contact_email: vendor.contact_email ?? "",
  });
  const [gstDoc, setGstDoc] = useState<DocumentRef | null>(vendor.gst_certificate_document ?? null);
  const [panDoc, setPanDoc] = useState<DocumentRef | null>(vendor.pan_card_document ?? null);
  const { busy, error, fields, saved, run } = useSave(onSaved, onNext);
  const business = true;
  const set = (k: Exclude<keyof typeof f, "is_manufacturer">) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const blank = (v: string) => (v.trim() ? v.trim() : null);

  function submit(e: FormEvent) {
    e.preventDefault();
    run(() =>
      api<Vendor>("/vendor/profile", {
        method: "PUT",
        body: {
          kind: f.kind,
          trade_name: f.trade_name,
          legal_name: blank(f.legal_name),
          business_type: business ? blank(f.business_type) : null,
          gstin: business ? blank(f.gstin) : null,
          pan: blank(f.pan),
          address_line: blank(f.address_line),
          district_code: blank(f.district_code),
          pincode: blank(f.pincode),
          is_manufacturer: f.is_manufacturer,
          factory_address_line: f.is_manufacturer ? blank(f.factory_address_line) : null,
          factory_district_code: f.is_manufacturer ? blank(f.factory_district_code) : null,
          factory_pincode: f.is_manufacturer ? blank(f.factory_pincode) : null,
          contact_phone: blank(f.contact_phone),
          contact_email: blank(f.contact_email),
          // Only send documents that changed; the backend keeps the attached one otherwise.
          gst_certificate_document_id: business && gstDoc && gstDoc.id !== vendor.gst_certificate_document?.id ? gstDoc.id : null,
          pan_card_document_id: panDoc && panDoc.id !== vendor.pan_card_document?.id ? panDoc.id : null,
        },
      }),
    );
  }

  const districtOptions = (["AP", "TG"] as const).flatMap((s) =>
    options.districts.filter((d) => d.state === s).map((d) => ({ value: d.code, label: `${d.name} (${STATE_NAMES[s]})` })),
  );

  return (
    <Section title="Business details" intro="Fill these in exactly as on your PAN card and GST certificate.">
      <form onSubmit={submit} className="space-y-6" noValidate>
        <RequiredNote />
        {error && <Alert kind="error">{error}</Alert>}
        <fieldset disabled={locked} className="space-y-6">
          <Group title="Who you are">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business name" required hint="Farmers see this name" value={f.trade_name} onChange={set("trade_name")} error={fields.trade_name} />
              <Field required label="Legal name" hint={business ? "As on your GST certificate" : undefined} value={f.legal_name} onChange={set("legal_name")} error={fields.legal_name} />
              {business && (
                <SelectField
                  label="Business type" required
                  value={f.business_type}
                  onChange={set("business_type")}
                  placeholder="Choose…"
                  options={options.business_types.map((t) => ({ value: t, label: BUSINESS_TYPE_LABELS[t] ?? t }))}
                  error={fields.business_type}
                />
              )}
              {business && (
                <Field label="GSTIN" required placeholder="37ABCDE1234F1Z5" maxLength={15} value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} error={fields.gstin} />
              )}
              <Field label="PAN" required placeholder="ABCDE1234F" maxLength={10} value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} error={fields.pan} />
            </div>
          </Group>

          <Group title="Corporate address" hint="Your registered office, where your business is run from">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Street address" required placeholder="Door no., street, area" className="sm:col-span-2" value={f.address_line} onChange={set("address_line")} error={fields.address_line} />
              <SelectField label="District" required value={f.district_code} onChange={set("district_code")} placeholder="Choose…" options={districtOptions} error={fields.district_code} />
              <Field
                label="Pincode" required
                inputMode="numeric"
                maxLength={6}
                placeholder="522001"
                value={f.pincode}
                onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, "") })}
                error={fields.pincode}
                hint={vendor.postal_district && f.pincode === vendor.pincode ? `Post office district: ${vendor.postal_district}` : undefined}
              />
            </div>
          </Group>

          <Group title="Factory" hint="Only if you make the products you sell">
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-brand-600"
                checked={f.is_manufacturer}
                onChange={(e) => setF({ ...f, is_manufacturer: e.target.checked })}
              />
              <span>
                <span className="block font-medium">I manufacture products</span>
                <span className="text-micro text-muted">Add the address of your factory if it is different from your corporate address.</span>
              </span>
            </label>
            {f.is_manufacturer && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Factory street address" required placeholder="Plot no., industrial area" className="sm:col-span-2" value={f.factory_address_line} onChange={set("factory_address_line")} error={fields.factory_address_line} />
                <SelectField label="Factory district" required value={f.factory_district_code} onChange={set("factory_district_code")} placeholder="Choose…" options={districtOptions} error={fields.factory_district_code} />
                <Field
                  label="Factory pincode" required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="500001"
                  value={f.factory_pincode}
                  onChange={(e) => setF({ ...f, factory_pincode: e.target.value.replace(/\D/g, "") })}
                  error={fields.factory_pincode}
                />
              </div>
            )}
          </Group>

          <Group title="Contact" hint="How Annadata and farmers reach you">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone" required type="tel" placeholder="98765 43210" value={f.contact_phone} onChange={set("contact_phone")} error={fields.contact_phone} />
              <Field label="Email" optional type="email" placeholder="business@example.com" value={f.contact_email} onChange={set("contact_email")} error={fields.contact_email} />
            </div>
          </Group>

          <Group title="Documents" hint="A clear photo or scan of each">
            <div className="grid gap-4 sm:grid-cols-2">
              {business && <DocumentField required label="GST registration certificate" kind="gst_certificate" value={gstDoc} onChange={setGstDoc} disabled={locked} />}
              <DocumentField required label="PAN card" kind="pan_card" value={panDoc} onChange={setPanDoc} disabled={locked} />
            </div>
          </Group>
        </fieldset>
        <StepActions busy={busy} saved={saved} locked={locked} onBack={onBack} label={saveLabel({ onNext, nextLabel })} />
      </form>
    </Section>
  );
}

// ---------- 2. What you offer ----------

export function OfferingsStep({ vendor, options, onSaved, locked, onNext, onBack, nextLabel }: StepProps) {
  const [codes, setCodes] = useState<string[]>(vendor.capabilities.map((c) => c.code));
  const { busy, error, saved, run } = useSave(onSaved, onNext);
  const groups = useMemo(() => {
    const out: Record<string, VendorOptions["capabilities"]> = {};
    for (const c of options.capabilities) (out[c.group] ??= []).push(c);
    return out;
  }, [options.capabilities]);
  const toggle = (code: string) => setCodes(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);

  function submit(e: FormEvent) {
    e.preventDefault();
    run(() =>
      api<Vendor>("/vendor/capabilities", {
        method: "PUT",
        body: { codes },
      }),
    );
  }

  return (
    <Section title="What you offer" intro="Tick everything you sell to farmers. Licensed products need a licence, which we ask for in the Licences step. Organic and bio products need no licence; Annadata approves each product before farmers see it.">
      <form onSubmit={submit} className="space-y-6" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        <fieldset disabled={locked} className="space-y-6">
          {Object.entries(groups).map(([group, caps]) => (
            <div key={group}>
              <h3 className="mb-2 text-sm font-semibold text-muted">{GROUP_LABELS[group] ?? group}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {caps.map((c) => (
                  <label
                    key={c.code}
                    className={clsx(
                      "flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm",
                      codes.includes(c.code) ? "border-brand-600 bg-brand-50" : "border-line hover:bg-canvas",
                    )}
                  >
                    <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={codes.includes(c.code)} onChange={() => toggle(c.code)} />
                    <span>
                      <span className="block font-medium">{c.name}</span>
                      {c.licences.length > 0 && (
                        <span className="text-micro text-muted">Needs: {c.licences.map((l) => options.licence_types[l]).join(", ")}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <StepActions busy={busy} saved={saved} locked={locked} onBack={onBack} label={saveLabel({ onNext, nextLabel })} disabled={codes.length === 0} />
      </form>
    </Section>
  );
}

// ---------- 3. Districts ----------

export function AreasStep({ vendor, options, onSaved, locked, onNext, onBack, nextLabel, backLabel, compact }: StepProps) {
  const [chosen, setChosen] = useState<string[]>(vendor.service_areas.map((a) => a.code));
  const { busy, error, saved, run } = useSave(onSaved, onNext);

  const approved = vendor.status === "approved";
  const removed = vendor.service_areas.filter((a) => !chosen.includes(a.code));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (
      approved &&
      removed.length > 0 &&
      !window.confirm(
        `Stop serving ${removed.map((a) => a.name).join(", ")}? Your products and ads will no longer show to farmers there.`,
      )
    )
      return;
    run(() => api<Vendor>("/vendor/service-areas", { method: "PUT", body: { district_codes: chosen } }));
  }

  return (
    <Section compact={compact} title="Districts you serve" intro="Farmers in these districts will see you. You can deliver or work in more than your own district.">
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        {approved && !locked && removed.length > 0 && (
          <Alert kind="warning">
            Removing {removed.map((a) => a.name).join(", ")}: your products and ads stop showing to farmers there when you
            save.
          </Alert>
        )}
        <DistrictPicker districts={options.districts} value={chosen} onChange={setChosen} readOnly={locked} />
        <StepActions
          busy={busy}
          saved={saved && !onNext}
          locked={locked}
          onBack={onBack}
          backLabel={backLabel}
          disabled={chosen.length === 0}
          label={nextLabel ?? (onNext ? "Save and continue" : `Save (${chosen.length} ${chosen.length === 1 ? "district" : "districts"})`)}
        />
      </form>
    </Section>
  );
}

// ---------- 4. Bank account ----------

export function BankStep({ vendor, onSaved, locked, onNext, onBack }: StepProps) {
  const bank = vendor.bank_account;
  const [f, setF] = useState({ holder_name: bank?.holder_name ?? "", ifsc: bank?.ifsc ?? "", account_number: "", confirm: "" });
  const { busy, error, fields, saved, run } = useSave(onSaved);
  const [editing, setEditing] = useState(!bank);
  const mismatch = f.confirm.length > 0 && f.confirm !== f.account_number;

  function submit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const v = await api<Vendor>("/vendor/bank-account", {
        method: "PUT",
        body: {
          holder_name: f.holder_name,
          ifsc: f.ifsc,
          account_number: f.account_number,
        },
      });
      setEditing(false);
      setF({ ...f, account_number: "", confirm: "" });
      return v;
    });
  }

  return (
    <Section title="Bank account" intro="Payments for your orders go here. The account number is stored encrypted; only the last 4 digits are ever shown.">
      {bank && !editing && (
        <div className="space-y-4">
          {saved && <Alert kind="success">Bank account saved.</Alert>}
          <dl className="grid gap-4 rounded-md border border-line p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Account holder</dt>
              <dd className="font-medium">{bank.holder_name}</dd>
            </div>
            <div>
              <dt className="text-muted">Account number</dt>
              <dd className="font-mono">{bank.account_masked}</dd>
            </div>
            <div>
              <dt className="text-muted">IFSC</dt>
              <dd className="font-mono">{bank.ifsc}</dd>
            </div>
            <div>
              <dt className="text-muted">Bank and branch</dt>
              <dd>{bank.bank_name ? `${bank.bank_name}, ${bank.branch}` : "Couldn't look up (checked later)"}</dd>
            </div>
          </dl>
          {!locked && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Change bank account
            </Button>
          )}
          {onNext && <StepActions onBack={onBack} label="Continue" submit={false} onNext={onNext} />}
        </div>
      )}
      {editing && !locked && (
        <form onSubmit={submit} className="space-y-5" noValidate>
        <RequiredNote />
          {error && <Alert kind="error">{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Account holder name" required value={f.holder_name} onChange={(e) => setF({ ...f, holder_name: e.target.value })} error={fields.holder_name} />
            <Field label="IFSC" required placeholder="SBIN0001234" maxLength={11} value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase() })} error={fields.ifsc} hint="On your cheque book or passbook" />
            <Field label="Account number" required inputMode="numeric" autoComplete="off" value={f.account_number} onChange={(e) => setF({ ...f, account_number: e.target.value.replace(/\D/g, "") })} error={fields.account_number} />
            <Field
              label="Account number again" required
              inputMode="numeric"
              autoComplete="off"
              value={f.confirm}
              onChange={(e) => setF({ ...f, confirm: e.target.value.replace(/\D/g, "") })}
              error={mismatch ? "The two numbers don't match" : undefined}
            />
          </div>
          <StepActions
            busy={busy}
            onBack={bank ? () => setEditing(false) : onBack}
            backLabel={bank ? "Cancel" : "Back"}
            label="Save bank account"
            disabled={!f.holder_name || !f.ifsc || !f.account_number || f.confirm !== f.account_number}
          />
        </form>
      )}
      {!bank && locked && <p className="text-sm text-muted">No bank account added.</p>}
    </Section>
  );
}

// ---------- 5. Licences ----------

function LicenceForm({
  options,
  initial,
  onDone,
  onCancel,
  allowedTypes,
  presetType,
}: {
  options: VendorOptions;
  initial?: Licence;
  onDone: (v: Vendor) => void;
  onCancel: () => void;
  allowedTypes: string[];
  presetType?: string;
}) {
  const [f, setF] = useState({
    licence_type: initial?.licence_type ?? presetType ?? allowedTypes[0] ?? "",
    number: initial?.number ?? "",
    issuing_authority: initial?.issuing_authority ?? "",
    valid_from: initial?.valid_from ?? "",
    valid_until: initial?.valid_until ?? "",
  });
  const [doc, setDoc] = useState<DocumentRef | null>(initial?.document ?? null);
  const [otherName, setOtherName] = useState(initial?.other_name ?? "");
  const [report, setReport] = useState<DocumentRef | null>(initial?.test_report ?? null);
  const { busy, error, fields, run } = useSave(onDone);
  const other = f.licence_type === "other";

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      ...f,
      issuing_authority: f.issuing_authority || null,
      valid_from: f.valid_from || null,
      document_id: doc && doc.id !== initial?.document?.id ? doc.id : null,
      other_name: other ? otherName.trim() : null,
      test_report_document_id: other && report && report.id !== initial?.test_report?.id ? report.id : null,
    };
    run(() =>
      initial
        ? api<Vendor>(`/vendor/licences/${initial.id}`, { method: "PUT", body })
        : api<Vendor>("/vendor/licences", { method: "POST", body }),
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-md border border-line bg-canvas p-4" noValidate>
        <RequiredNote />
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Licence" required
          value={f.licence_type}
          onChange={(e) => {
            setF({ ...f, licence_type: e.target.value });
            setDoc(null); // a copy belongs to one licence type
            setReport(null);
          }}
          options={allowedTypes.map((t) => ({ value: t, label: options.licence_types[t] }))}
        />
        {other && (
          <Field
            label="Name of the licence" required
            placeholder="e.g. Bio-fertilizer production licence"
            hint="A licence that isn't in the list"
            value={otherName}
            onChange={(e) => setOtherName(e.target.value)}
            error={fields.other_name}
          />
        )}
        <Field label="Licence number" required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} error={fields.number} />
        <Field label="Issued by" optional placeholder="e.g. Joint Director of Agriculture, Guntur" value={f.issuing_authority} onChange={(e) => setF({ ...f, issuing_authority: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valid from" optional type="date" value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} />
          <Field label="Valid until" required type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} error={fields.valid_until} />
        </div>
      </div>
      <DocumentField required={!other} optional={other} label="Copy of the licence" kind={other ? "other_licence" : f.licence_type} value={doc} onChange={setDoc} />
      {other && <DocumentField required label="Testing report" kind="test_report" value={report} onChange={setReport} />}
      {other && fields.test_report_document_id && <p className="text-sm text-danger">Upload the testing report.</p>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} disabled={!f.licence_type || !f.number || !f.valid_until || (other && (otherName.trim().length < 2 || !report))}>
          {initial ? "Save licence" : "Add licence"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function LicencesStep({ vendor, options, onSaved, locked, onNext, onBack }: StepProps) {
  const [adding, setAdding] = useState<string | false>(false); // false, or the licence type being added ("" = any)
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const needed = vendor.missing.filter((m) => m.code.startsWith("licence") || m.code.startsWith("test_report"));
  const allTypes = Object.keys(options.licence_types);

  async function remove(id: string) {
    setProblem("");
    try {
      onSaved(await api<Vendor>(`/vendor/licences/${id}`, { method: "DELETE" }));
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't delete.");
    }
  }

  return (
    <Section title="Licences" intro="Licences needed for what you offer, with expiry dates. We remind you before they expire. If your licence isn't in the list, choose Other licence and upload its testing report.">
      {needed.length > 0 && (
        <Alert kind="warning">
          <p className="font-medium">Still needed:</p>
          <ul className="mt-2 space-y-2">
            {needed.map((m) => {
              const type = m.code.split(":")[1];
              const missingLicence = m.code.startsWith("licence:");
              const existing = m.code.startsWith("test_report:")
                ? vendor.licences.find((l) => l.id === type)
                : vendor.licences.find((l) => l.licence_type === type);
              return (
                <li key={m.code} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{m.message}</span>
                  {!locked && (
                    <Button
                      variant="secondary"
                      className="h-8 text-micro"
                      onClick={() => (missingLicence || !existing ? setAdding(type) : setEditing(existing.id))}
                    >
                      {missingLicence || !existing ? <><Plus className="size-3.5" /> Add this licence</> : <><Pencil className="size-3.5" /> {m.code.startsWith("test_report:") ? "Add the testing report" : "Add the copy"}</>}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Alert>
      )}
      {problem && <Alert kind="error">{problem}</Alert>}
      {vendor.licences.length === 0 && adding === false && <p className="text-sm text-muted">No licences added yet.</p>}
      <ul className="space-y-3">
        {vendor.licences.map((l) =>
          editing === l.id ? (
            <li key={l.id}>
              <LicenceForm
                options={options}
                initial={l}
                allowedTypes={allTypes}
                onCancel={() => setEditing(null)}
                onDone={(v) => {
                  setEditing(null);
                  onSaved(v);
                }}
              />
            </li>
          ) : (
            <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line p-4">
              <div className="text-sm">
                <p className="font-medium">{l.licence_name}</p>
                <p className="text-muted">
                  No. {l.number} · valid until {new Date(l.valid_until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </p>
                <div className="mt-1.5 flex gap-2">
                  {l.expired ? <Badge tone="danger">Expired</Badge> : l.days_left <= 30 ? <Badge tone="warning">{l.days_left} days left</Badge> : <Badge tone="success">Valid</Badge>}
                  {l.licence_type !== "other" && !l.document && <Badge tone="warning">Copy missing</Badge>}
                  {l.licence_type === "other" && !l.test_report && <Badge tone="warning">Testing report missing</Badge>}
                </div>
              </div>
              {!locked && (
                <div className="flex gap-1">
                  <Button variant="ghost" className="h-8 px-2" onClick={() => setEditing(l.id)} aria-label={`Edit ${l.licence_name}`}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" className="h-8 px-2 text-danger" onClick={() => remove(l.id)} aria-label={`Delete ${l.licence_name}`}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              )}
            </li>
          ),
        )}
      </ul>
      {!locked &&
        (adding !== false ? (
          <LicenceForm
            key={adding}
            options={options}
            allowedTypes={allTypes}
            presetType={adding || undefined}
            onCancel={() => setAdding(false)}
            onDone={(v) => {
              setAdding(false);
              onSaved(v);
            }}
          />
        ) : (
          <Button variant="secondary" onClick={() => setAdding("")}>
            <Plus className="size-4" /> {vendor.licences.length ? "Add another licence" : "Add a licence"}
          </Button>
        ))}
      {onNext && adding === false && editing === null && <StepActions onBack={onBack} label="Continue" submit={false} onNext={onNext} />}
    </Section>
  );
}

// ---------- 6. Review and submit ----------

export function SubmitStep({ vendor, onSaved, locked, goTo, onBack }: StepProps & { goTo: (step: string, code: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      onSaved(await api<Vendor>("/vendor/submit", { method: "POST" }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  if (locked) {
    return vendor.status === "approved" ? (
      <Section title="Approved">
        <Alert kind="success">
          Your application is approved. <Link href="/vendor/listings" className="underline">Add your products and services</Link>.
        </Alert>
      </Section>
    ) : (
      <Section title="Submitted">
        <Alert kind="info">Your application is with Annadata. We&apos;ll email you when it&apos;s reviewed.</Alert>
      </Section>
    );
  }
  return (
    <Section title="Review and submit" intro="Once submitted, the application is locked while Annadata reviews it.">
      {vendor.missing.length > 0 ? (
        <Alert kind="warning">
          <p className="font-medium">Before you can submit, add:</p>
          <ul className="mt-1 space-y-1">
            {vendor.missing.map((m) => (
              <li key={m.code}>
                <button type="button" className="text-left underline hover:no-underline" onClick={() => goTo("", m.code)}>
                  {m.message}
                </button>
              </li>
            ))}
          </ul>
        </Alert>
      ) : (
        <div className="space-y-4">
          <Alert kind="success">Everything is filled in.</Alert>
          {error && <Alert kind="error">{error}</Alert>}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            I confirm the details and documents are true and belong to my business. I agree that Annadata may check them.
          </label>
          <Button onClick={submit} loading={busy} disabled={!confirmed}>
            Submit application
          </Button>
        </div>
      )}
      {onBack && (
        <div className="border-t border-line pt-5">
          <Button type="button" variant="ghost" onClick={onBack}>
            <ArrowLeft className="size-4" /> Back
          </Button>
        </div>
      )}
    </Section>
  );
}
