"use client";

import clsx from "clsx";
import { Check, Clock, PackagePlus, XCircle } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/dialog";
import { DocumentField } from "@/components/document-field";
import { Alert, Button, Field, FieldLabel, RequiredNote } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { type DocumentRef, GROUP_LABELS, type Vendor, type VendorOptions } from "@/lib/vendor";

type LicenceForm = { number: string; issuing_authority: string; valid_from: string; valid_until: string; doc: DocumentRef | null };
const EMPTY: LicenceForm = { number: "", issuing_authority: "", valid_from: "", valid_until: "", doc: null };

/** Offerings an approved vendor asked for later: being checked, or refused with Annadata's reason. */
export function requestsOf(vendor: Vendor) {
  return vendor.capabilities.filter((c) => (c.status === "pending" || c.status === "rejected") && (c.requested_at || c.review_reason));
}

/** Licence types these offerings need that the vendor doesn't hold today and hasn't already sent. */
function neededLicences(vendor: Vendor, options: VendorOptions, codes: string[], teamSize: number) {
  const held = new Set(
    vendor.licences.filter((l) => (l.status === "valid" && l.days_left > 0) || l.status === "pending_review").map((l) => l.licence_type),
  );
  const out = new Map<string, string>(); // licence type → offering that needs it
  for (const code of codes) {
    const cap = options.capabilities.find((c) => c.code === code);
    const types = [...(cap?.licences ?? [])];
    if (code === "labour" && teamSize >= options.contract_labour_threshold) types.push("contract_labour_licence");
    for (const t of types) if (!held.has(t) && !out.has(t)) out.set(t, cap?.name ?? code);
  }
  return out;
}

/** "Sell something new": pick offerings, attach the licences they need, send to Annadata. */
export function SellMoreDialog({
  vendor,
  options,
  open,
  onClose,
  onDone,
}: {
  vendor: Vendor;
  options: VendorOptions;
  open: boolean;
  onClose: () => void;
  onDone: (v: Vendor) => void;
}) {
  const status = new Map(vendor.capabilities.map((c) => [c.code, c.status]));
  const available = options.capabilities.filter((c) => status.get(c.code) !== "approved" && status.get(c.code) !== "pending");
  const groups = Object.entries(
    available.reduce<Record<string, typeof available>>((acc, c) => ((acc[c.group] ??= []).push(c), acc), {}),
  );
  const [codes, setCodes] = useState<string[]>([]);
  const [team, setTeam] = useState(vendor.labour_team_size?.toString() ?? "");
  const [forms, setForms] = useState<Record<string, LicenceForm>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  const needed = neededLicences(vendor, options, codes, Number(team) || 0);
  const form = (t: string) => forms[t] ?? EMPTY;
  const setForm = (t: string, patch: Partial<LicenceForm>) => setForms({ ...forms, [t]: { ...form(t), ...patch } });
  const toggle = (code: string) => setCodes(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);
  const complete =
    codes.length > 0 &&
    (!codes.includes("labour") || Number(team) > 0) &&
    [...needed.keys()].every((t) => form(t).number.trim() && form(t).valid_until && form(t).doc);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      onDone(
        await api<Vendor>("/vendor/offerings/requests", {
          body: {
            codes,
            labour_team_size: codes.includes("labour") && team ? Number(team) : null,
            licences: [...needed.keys()].map((t) => ({
              licence_type: t,
              number: form(t).number,
              issuing_authority: form(t).issuing_authority || null,
              valid_from: form(t).valid_from || null,
              valid_until: form(t).valid_until,
              document_id: form(t).doc!.id,
            })),
          },
        }),
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(err.message);
      } else setError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Sell something new">
      <form onSubmit={submit} className="space-y-5">
        <p className="text-sm text-muted">
          Choose what you want to start selling. If it needs a licence, add it here. Annadata checks it, and you can list these products as soon as
          it&apos;s approved. What you sell today isn&apos;t affected.
        </p>
        {error && <Alert kind="error">{error}</Alert>}

        {available.length === 0 ? (
          <Alert kind="info">You already sell, or have asked for, everything Annadata 360 offers.</Alert>
        ) : (
          <fieldset className="space-y-3">
            <legend className="mb-2">
              <FieldLabel required>What do you want to sell?</FieldLabel>
            </legend>
            {groups.map(([group, caps]) => (
              <div key={group}>
                <p className="mb-1.5 text-micro font-semibold uppercase tracking-wide text-muted">{GROUP_LABELS[group] ?? group}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {caps.map((c) => {
                    const on = codes.includes(c.code);
                    return (
                      <label
                        key={c.code}
                        className={clsx(
                          "flex cursor-pointer items-start gap-2.5 rounded-sm border px-3 py-2.5 text-sm transition-colors",
                          on ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-600",
                        )}
                      >
                        <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(c.code)} />
                        <span
                          className={clsx(
                            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                            on ? "border-brand-600 bg-brand-600 text-white" : "border-gray300",
                          )}
                          aria-hidden
                        >
                          {on && <Check className="size-3" />}
                        </span>
                        <span>
                          <span className="block font-medium">{c.name}</span>
                          {c.licences.length > 0 && (
                            <span className="block text-micro text-muted">Needs {c.licences.map((t) => options.licence_types[t] ?? t).join(", ")}</span>
                          )}
                          {status.get(c.code) === "rejected" && <span className="block text-micro text-warning">Asked before; you can ask again</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
            {fields.codes && <p className="text-sm text-danger">{fields.codes}</p>}
          </fieldset>
        )}

        {codes.includes("labour") && (
          <Field
            label="How many workers are in your labour team?"
            required
            inputMode="numeric"
            value={team}
            onChange={(e) => setTeam(e.target.value.replace(/\D/g, ""))}
            error={fields.labour_team_size}
            hint={`Teams of ${options.contract_labour_threshold} or more need a contract labour licence.`}
          />
        )}

        {[...needed.entries()].map(([t, offering]) => (
          <div key={t} className="space-y-3 rounded-sm border border-line bg-canvas p-4">
            <div>
              <p className="font-semibold">{options.licence_types[t] ?? t}</p>
              <p className="text-micro text-muted">Needed for {offering}</p>
            </div>
            {fields[`licences.${t}`] && <p className="text-sm text-danger">{fields[`licences.${t}`]}</p>}
            <Field label="Licence number" required value={form(t).number} onChange={(e) => setForm(t, { number: e.target.value })} />
            <Field label="Issued by" optional value={form(t).issuing_authority} onChange={(e) => setForm(t, { issuing_authority: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Valid from" optional type="date" value={form(t).valid_from} onChange={(e) => setForm(t, { valid_from: e.target.value })} />
              <Field label="Valid until" required type="date" value={form(t).valid_until} onChange={(e) => setForm(t, { valid_until: e.target.value })} />
            </div>
            <DocumentField required label="Copy of the licence" kind={t} value={form(t).doc} onChange={(doc) => setForm(t, { doc })} />
          </div>
        ))}

        {codes.length > 0 && needed.size > 0 && <RequiredNote />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!complete}>
            Send to Annadata
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** What the vendor asked to sell after approval, and where each request stands. */
export function OfferingRequests({ vendor, onAskAgain }: { vendor: Vendor; onAskAgain?: () => void }) {
  const rows = requestsOf(vendor);
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface shadow-sm">
      {rows.map((c) => {
        const pending = c.status === "pending";
        return (
          <li key={c.code} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <span className={clsx("flex size-9 shrink-0 items-center justify-center rounded-full", pending ? "bg-info-bg text-info" : "bg-danger-bg text-danger")}>
              {pending ? <Clock className="size-[18px]" aria-hidden /> : <XCircle className="size-[18px]" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-caption font-semibold">
                {pending ? `Annadata is checking your request to sell ${c.name}` : `Annadata didn't approve ${c.name}`}
              </p>
              <p className="text-sm text-muted">
                {pending
                  ? `Sent ${c.requested_at ? new Date(c.requested_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}. We'll email you when it's decided.`
                  : (c.review_reason ?? "No reason given.")}
              </p>
            </div>
            {!pending && onAskAgain && (
              <Button variant="secondary" className="h-8 text-micro" onClick={onAskAgain}>
                <PackagePlus className="size-3.5" /> Ask again
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
