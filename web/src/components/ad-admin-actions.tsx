"use client";

import clsx from "clsx";
import { Check, CircleCheck, IndianRupee, Languages, Pause, Pencil, Play, X } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";

import { TeluguFields } from "@/components/ad-telugu";
import type { Me } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Button, Field, FieldLabel, SelectField, TextAreaField } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { type AdminPromotion, type AdTelugu, fmtDate, inr, OFFLINE_METHODS } from "@/lib/promotions";

type Kind = "reject" | "payment" | "edit" | "telugu";

/**
 * What AgriMart's team can do with an ad, by its status: approve or reject it, record the payment, pause and resume
 * it, change it, correct its Telugu, or cancel it before it's paid. The server checks every permission again.
 */
export function AdActions({
  p,
  me,
  twoPerson,
  onChange,
}: {
  p: AdminPromotion;
  me: Me;
  twoPerson: boolean;
  onChange: (p: AdminPromotion) => void;
}) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const canManage = me.permissions.includes("promotions.manage");
  const canApprove = me.permissions.includes("promotions.approve");
  const madeByMe = p.created_by_user_id === me.id;

  async function post(action: string) {
    setBusy(action);
    setError("");
    try {
      onChange(await api<AdminPromotion>(`/admin/promotions/${p.id}/${action}`, { method: "POST" }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy("");
    }
  }
  const done = (next: AdminPromotion) => {
    setOpen(null);
    onChange(next);
  };

  const s = p.status;
  const editable = canManage && ["in_review", "pending_payment", "scheduled", "live", "paused"].includes(s);
  return (
    <>
      {error && (
        <div className="w-full">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      {s === "in_review" && canApprove && madeByMe && twoPerson && (
        <p className="self-center text-micro text-muted">You made this ad, so another admin approves it.</p>
      )}
      {s === "in_review" && canApprove && !(madeByMe && twoPerson) && (
        <>
          <Button variant="ghost" className="h-9" onClick={() => setOpen("reject")}>
            <X className="size-4" /> Reject
          </Button>
          <Button className="h-9" loading={busy === "approve"} onClick={() => post("approve")}>
            <CircleCheck className="size-4" /> {p.complimentary_reason ? "Approve and start" : "Approve"}
          </Button>
        </>
      )}
      {s === "pending_payment" && canManage && (
        <Button className="h-9" onClick={() => setOpen("payment")}>
          <IndianRupee className="size-4" /> Record payment
        </Button>
      )}
      {(s === "live" || s === "scheduled") && canManage && (
        <Button variant="secondary" className="h-9" loading={busy === "pause"} onClick={() => post("pause")}>
          <Pause className="size-4" /> Pause
        </Button>
      )}
      {s === "paused" && canManage && (
        <Button className="h-9" loading={busy === "resume"} onClick={() => post("resume")}>
          <Play className="size-4" /> Resume
        </Button>
      )}
      {editable && (
        <>
          <Button variant="secondary" className="h-9" onClick={() => setOpen("edit")}>
            <Pencil className="size-4" /> Edit
          </Button>
          <Button variant="secondary" className="h-9" onClick={() => setOpen("telugu")}>
            <Languages className="size-4" /> Telugu
          </Button>
        </>
      )}
      {(s === "in_review" || s === "pending_payment") && canManage && (
        <Button variant="ghost" className="h-9" loading={busy === "cancel"} onClick={() => post("cancel")}>
          Cancel ad
        </Button>
      )}

      <RejectDialog p={p} open={open === "reject"} onClose={() => setOpen(null)} onDone={done} />
      <PaymentDialog p={p} open={open === "payment"} onClose={() => setOpen(null)} onDone={done} />
      {open === "edit" && <EditDialog p={p} onClose={() => setOpen(null)} onDone={done} />}
      {open === "telugu" && <TeluguDialog p={p} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

type DialogProps = { p: AdminPromotion; onClose: () => void; onDone: (p: AdminPromotion) => void };

/** Sends the form and hands back the updated ad, or shows the server's message. */
function useSend(p: AdminPromotion, onDone: (p: AdminPromotion) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(path: string, method: "POST" | "PUT" | "PATCH", body: unknown) {
    setBusy(true);
    setError("");
    try {
      onDone(await api<AdminPromotion>(`/admin/promotions/${p.id}${path}`, { method, body }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, send };
}

function Form({
  onSubmit,
  onClose,
  error,
  busy,
  submit,
  disabled,
  danger,
  children,
}: {
  onSubmit: () => void;
  onClose: () => void;
  error: string;
  busy: boolean;
  submit: string;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant={danger ? "danger" : "primary"} loading={busy} disabled={disabled}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

function RejectDialog({ p, open, onClose, onDone }: DialogProps & { open: boolean }) {
  const [reason, setReason] = useState("");
  const { busy, error, send } = useSend(p, onDone);
  return (
    <Dialog open={open} onClose={onClose} title="Reject this ad?">
      <p className="text-sm text-muted">
        “{p.product_name}” for {p.vendor_name} won&apos;t run. Whoever made it sees your reason and can make a new one.
      </p>
      <Form
        onSubmit={() => send("/reject", "POST", { reason: reason.trim() })}
        onClose={onClose}
        error={error}
        busy={busy}
        submit="Reject"
        disabled={reason.trim().length < 3}
        danger
      >
        <TextAreaField
          label="Reason"
          required
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. The offer price is above the vendor's MRP"
        />
      </Form>
    </Dialog>
  );
}

function PaymentDialog({ p, open, onClose, onDone }: DialogProps & { open: boolean }) {
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const { busy, error, send } = useSend(p, onDone);
  const needsReference = method !== "cash";
  return (
    <Dialog open={open} onClose={onClose} title="Record the payment">
      <p className="text-sm text-muted">
        {p.vendor_name} pays <span className="font-semibold text-ink">{inr(p.total_paise)}</span> (incl. {inr(p.gst_paise)} GST).
        Once you save, the ad starts on {fmtDate(p.start_date)} (or now, if that day has passed) and the vendor is emailed.
      </p>
      <Form
        onSubmit={() => send("/payment", "POST", { method, reference: reference.trim() || null })}
        onClose={onClose}
        error={error}
        busy={busy}
        submit={`Received ${inr(p.total_paise)}`}
        disabled={needsReference && !reference.trim()}
      >
        <SelectField
          label="Paid by"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          options={OFFLINE_METHODS.map((m) => ({ value: m.value, label: m.label }))}
        />
        <Field
          label={method === "cheque" ? "Cheque number" : method === "cash" ? "Receipt number" : "UTR / reference number"}
          required={needsReference}
          optional={!needsReference}
          maxLength={60}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
      </Form>
    </Dialog>
  );
}

function EditDialog({ p, onClose, onDone }: DialogProps) {
  const paid = ["scheduled", "live", "paused"].includes(p.status);
  const [headline, setHeadline] = useState(p.headline ?? "");
  const [offer, setOffer] = useState(p.offer_price_paise ? String(p.offer_price_paise / 100) : "");
  const [districts, setDistricts] = useState<string[]>(p.district_codes);
  // The ad runs until the start of ends_at, so its last day is the day before.
  const lastDay = p.ends_at ? new Date(new Date(p.ends_at).getTime() - 1000).toLocaleDateString("en-CA") : "";
  const [endDate, setEndDate] = useState(lastDay);
  const { busy, error, send } = useSend(p, onDone);

  function save() {
    const body: Record<string, unknown> = {};
    if (headline.trim() !== (p.headline ?? "")) body.headline = headline.trim() || null;
    if (p.tag === "offer" && Math.round(Number(offer) * 100) !== p.offer_price_paise) body.offer_price_paise = Math.round(Number(offer) * 100);
    if (districts.join() !== p.district_codes.join()) body.district_codes = districts;
    if (paid && endDate && endDate !== lastDay) body.end_date = endDate;
    if (Object.keys(body).length === 0) return onClose();
    send("", "PATCH", body);
  }

  return (
    <Dialog open onClose={onClose} title="Change this ad">
      <p className="text-sm text-muted">
        {paid
          ? "The price paid doesn't change. Farmers see the changes on their next refresh."
          : "Changing the districts works the price out again."}
      </p>
      <Form onSubmit={save} onClose={onClose} error={error} busy={busy} submit="Save changes" disabled={districts.length === 0}>
        <Field label="Short message on the ad" optional maxLength={60} value={headline} onChange={(e) => setHeadline(e.target.value)} />
        {p.tag === "offer" && (
          <Field
            label={`Offer price for ${p.pack_label} (₹)`}
            inputMode="decimal"
            required
            value={offer}
            onChange={(e) => setOffer(e.target.value.replace(/[^\d.]/g, ""))}
            hint={p.mrp_paise ? `MRP ${inr(p.mrp_paise)}` : undefined}
          />
        )}
        <div className="space-y-1.5">
          <FieldLabel required>Districts</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {p.listing_districts.map((d) => {
              const on = districts.includes(d.code);
              return (
                <button
                  key={d.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDistricts(on ? districts.filter((c) => c !== d.code) : [...districts, d.code])}
                  className={clsx(
                    "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition",
                    on ? "border-brand-600 bg-brand-600 text-white" : "border-line text-ink hover:border-brand-600",
                  )}
                >
                  {on && <Check className="size-3.5" />} {d.name}
                </button>
              );
            })}
          </div>
        </div>
        {paid && (
          <Field
            label="Last day"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            hint="Move it later to give back days the ad was paused."
          />
        )}
      </Form>
    </Dialog>
  );
}

function TeluguDialog({ p, onClose, onDone }: DialogProps) {
  const typed = (key: keyof AdTelugu) => (p.telugu_typed.includes(key) ? p.telugu[key] : undefined);
  const [value, setValue] = useState<AdTelugu>(() => ({
    vendor_name: typed("vendor_name"),
    brand: typed("brand"),
    unit: typed("unit"),
    headline: typed("headline"),
  }));
  const auto: AdTelugu = Object.fromEntries(
    (Object.entries(p.telugu) as [keyof AdTelugu, string][]).filter(([k]) => !p.telugu_typed.includes(k)),
  );
  const { busy, error, send } = useSend(p, onDone);
  return (
    <Dialog open onClose={onClose} title="The ad in Telugu">
      <p className="text-sm text-muted">
        Farmers who use the app in Telugu see these words. Empty boxes use the automatic translation shown in grey.
      </p>
      {p.telugu.title && (
        <p className="mt-3 text-sm">
          Product: <span lang="te">{p.telugu.title}</span>
        </p>
      )}
      <Form onSubmit={() => send("/telugu", "PUT", value)} onClose={onClose} error={error} busy={busy} submit="Save Telugu">
        <TeluguFields
          value={value}
          onChange={setValue}
          auto={auto}
          english={{ vendor_name: p.vendor_name, brand: p.brand ?? undefined, unit: p.pack_label, headline: p.headline ?? undefined }}
        />
      </Form>
    </Dialog>
  );
}
