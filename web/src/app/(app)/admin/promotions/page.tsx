"use client";

import { Ban, ChevronDown, IndianRupee, Plus, Radio, Search, Store, Timer, Trash2, TrendingUp } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useState } from "react";
import useSWR from "swr";

import { AdActions } from "@/components/ad-admin-actions";
import type { Me } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, ButtonLink, Card, PageTitle, SelectField, Spinner, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import {
  type AdminPromotion,
  fmtDate,
  fmtDateTime,
  inr,
  type PromotionStatus,
  type PromotionSummary,
  type Rate,
  STATUS,
} from "@/lib/promotions";

const FILTERS: PromotionStatus[] = ["in_review", "pending_payment", "live", "scheduled", "paused", "ended", "rejected", "cancelled", "removed"];

export default function AdminPromotionsPage() {
  return (
    <Suspense>
      <Promotions />
    </Suspense>
  );
}

function Promotions() {
  const [state, setState] = useState(useSearchParams().get("state") ?? "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (state) params.set("state", state);
  if (q.trim()) params.set("q", q.trim());
  const { data: me } = useSWR<Me>("/me", fetcher, { revalidateOnFocus: false });
  const { data: summary, mutate: refreshSummary } = useSWR<PromotionSummary>("/admin/promotions/summary", fetcher);
  const { data: rows, error, mutate } = useSWR<AdminPromotion[]>(`/admin/promotions?${params}`, fetcher, { keepPreviousData: true });
  const canRemove = !!me?.permissions.includes("promotions.remove");
  const canManage = !!me?.permissions.includes("promotions.manage");
  const updated = (p: AdminPromotion) => {
    mutate(rows?.map((r) => (r.id === p.id ? p : r)), { revalidate: true });
    refreshSummary();
  };
  const [removing, setRemoving] = useState<AdminPromotion | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  function closeRemove() {
    setRemoving(null);
    setReason("");
    setRemoveError("");
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    setRemoveError("");
    try {
      const updated = await api<AdminPromotion>(`/admin/promotions/${removing.id}/remove`, { body: { reason: reason.trim() } });
      mutate(rows?.map((r) => (r.id === updated.id ? updated : r)), { revalidate: true });
      refreshSummary();
      closeRemove();
    } catch (err) {
      setRemoveError(err instanceof ApiError ? err.message : "Couldn't remove the ad.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle
        title="Promotions"
        subtitle="Ads in the farmer app: made by the Annadata team, approved, paid for and running"
        actions={
          canManage && (
            <ButtonLink href="/admin/promotions/new">
              <Plus className="size-4" aria-hidden /> New ad
            </ButtonLink>
          )
        }
      />

      {summary && summary.review_count > 0 && state !== "in_review" && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-bg px-4 py-3 text-sm">
          <span>
            <span className="font-semibold">
              {summary.review_count} {summary.review_count === 1 ? "ad is" : "ads are"} waiting for approval.
            </span>{" "}
            {summary.two_person_approval ? "Someone other than the person who made each ad approves it." : ""}
          </span>
          <Button variant="secondary" className="h-9" onClick={() => setState("in_review")}>
            Show them
          </Button>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat icon={IndianRupee} label="Total collected" value={summary ? inr(summary.revenue_paise) || "₹0" : "…"} note={summary ? `incl. ${inr(summary.gst_paise) || "₹0"} GST` : ""} />
        <Stat icon={TrendingUp} label="This month" value={summary ? inr(summary.revenue_this_month_paise) || "₹0" : "…"} note={summary ? `${summary.paid_count} paid in all` : ""} />
        <Stat icon={Radio} label="Live now" value={summary ? String(summary.live_count) : "…"} note={summary ? `${summary.scheduled_count} starting soon` : ""} />
        <Stat icon={Store} label="Paying vendors" value={summary ? String(summary.vendors_count) : "…"} note={summary ? `${summary.pending_count} unpaid carts` : ""} />
        <Stat icon={Ban} label="Removed ads" value={summary ? String(summary.removed_count) : "…"} note="kept here as history" />
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="relative block">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search vendor or payment ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SelectField
          label="Status"
          className="[&_label]:sr-only"
          value={state}
          onChange={(e) => setState(e.target.value)}
          placeholder="All statuses"
          options={FILTERS.map((s) => ({ value: s, label: STATUS[s].label }))}
        />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load promotions."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No promotions{state || q ? " match these filters" : " yet"}.</p>
        </Card>
      )}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-sm">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead className="border-b border-line bg-canvas text-micro uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Paid on</th>
                <th className="px-4 py-3 font-medium">Vendor</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Placement</th>
                <th className="px-4 py-3 font-medium">Runs</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Fragment key={p.id}>
                  <tr
                    className="cursor-pointer border-b border-line last:border-0 hover:bg-canvas"
                    onClick={() => setOpen(open === p.id ? null : p.id)}
                  >
                    <td className="whitespace-nowrap px-4 py-3">{p.payment ? fmtDate(p.payment.paid_at) : <span className="text-muted">—</span>}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{p.vendor_name}</p>
                      {p.vendor_phone && <p className="text-micro text-muted">{p.vendor_phone}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p>{p.product_name}</p>
                      <p className="text-micro text-muted">
                        {p.pack_label}
                        {p.offer_price_paise ? ` · offer ${inr(p.offer_price_paise)}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{p.placement_name}</p>
                      <p className="text-micro text-muted">{p.district_names.join(", ")}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p>{p.days} days</p>
                      <p className="text-micro text-muted">{p.starts_at ? `${fmtDate(p.starts_at)} – ${fmtDate(p.ends_at)}` : `from ${fmtDate(p.start_date)}`}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{inr(p.total_paise)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                      {p.complimentary_reason && <p className="mt-1 text-micro text-muted">Free ad</p>}
                    </td>
                    <td className="pr-3">
                      <ChevronDown className={`size-4 text-muted transition-transform ${open === p.id ? "rotate-180" : ""}`} />
                    </td>
                  </tr>
                  {open === p.id && (
                    <tr className="border-b border-line bg-canvas/60">
                      <td colSpan={8} className="px-4 py-4">
                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                          <D label="Paid by" value={p.payment ? `${p.payment.paid_by_name ?? "—"}${p.payment.paid_by_email ? ` (${p.payment.paid_by_email})` : ""}` : "Not paid"} />
                          <D label="Payment method" value={p.payment ? `${p.payment.method_name} · ${p.payment.method_detail}` : "—"} />
                          <D label="Payment ID" value={p.payment?.gateway_payment_id ?? "—"} mono />
                          <D label="Receipt" value={p.payment?.receipt_no ?? "—"} mono />
                          <D label="Paid at" value={p.payment ? fmtDateTime(p.payment.paid_at) : "—"} />
                          <D label="Gateway" value={p.payment ? `${p.payment.gateway} · ${p.payment.gateway_order_id}` : "—"} />
                          <D label="Plan" value={`${p.plan_name} × ${p.quantity}`} />
                          <D label="Made by" value={p.created_by_name ?? "—"} />
                          {p.reviewed_by_name && (
                            <D
                              label={p.status === "rejected" ? "Rejected by" : "Approved by"}
                              value={`${p.reviewed_by_name} · ${fmtDateTime(p.reviewed_at)}`}
                            />
                          )}
                          {p.complimentary_reason && <D label="Free ad because" value={p.complimentary_reason} />}
                          <D
                            label="Price breakdown"
                            value={`${inr(p.subtotal_paise)}${p.discount_paise ? ` − ${inr(p.discount_paise)}` : ""} + ${inr(p.gst_paise)} GST`}
                          />
                          <D label="Ad" value={[p.tag_name, p.headline].filter(Boolean).join(" · ")} />
                          <D label="MRP / price / offer" value={`${inr(p.mrp_paise) || "—"} / ${inr(p.price_paise)} / ${inr(p.offer_price_paise) || "—"}`} />
                          {p.showing_reason && <D label="Not showing because" value={p.showing_reason} />}
                        </dl>
                        {p.status === "rejected" && p.review_note && (
                          <div className="mt-4 rounded-md border border-danger/30 bg-danger-bg px-3 py-2.5 text-sm">
                            <p className="font-medium text-danger">Rejected by {p.reviewed_by_name ?? "Annadata"}</p>
                            <p className="mt-0.5 text-ink">Reason: {p.review_note}</p>
                          </div>
                        )}
                        {p.status === "removed" ? (
                          <div className="mt-4 rounded-md border border-danger/30 bg-danger-bg px-3 py-2.5 text-sm">
                            <p className="font-medium text-danger">
                              Removed by {p.removed_by_name ?? "Annadata"} on {fmtDateTime(p.removed_at)}
                            </p>
                            <p className="mt-0.5 text-ink">Reason: {p.removed_reason}</p>
                          </div>
                        ) : (
                          <div className="mt-4 flex flex-wrap justify-end gap-2">
                            {me && <AdActions p={p} me={me} twoPerson={summary?.two_person_approval ?? true} onChange={updated} />}
                            {canRemove && ["live", "scheduled", "paused"].includes(p.status) && (
                              <Button variant="danger" className="h-9" onClick={() => setRemoving(p)}>
                                <Trash2 className="size-4" /> Remove ad
                              </Button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RateCard canEdit={!!me?.permissions.includes("promotions.rates")} />

      <Dialog open={removing !== null} onClose={closeRemove} title="Remove this ad?">
        <p className="text-sm text-muted">
          “{removing?.product_name}” by {removing?.vendor_name} stops showing in the farmer app at once. It stays here under{" "}
          <span className="font-medium text-ink">Removed by Annadata</span> with your name and the reason, and the vendor is emailed
          the reason. The payment isn&apos;t refunded automatically.
        </p>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            remove();
          }}
        >
          <TextAreaField
            label="Reason (the vendor sees this)"
            required
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. The offer price is misleading"
          />
          {removeError && (
            <div className="mt-3">
              <Alert kind="error">{removeError}</Alert>
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={closeRemove}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>
              Remove ad
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function RateCard({ canEdit }: { canEdit: boolean }) {
  const { data: rates } = useSWR<Rate[]>("/admin/promotions/rates", fetcher, { revalidateOnFocus: false });
  return rates ? <RateEditor rates={rates} canEdit={canEdit} /> : null;
}

function RateEditor({ rates, canEdit }: { rates: Rate[]; canEdit: boolean }) {
  const [draft, setDraft] = useState<Rate[]>(rates);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const set = (i: number, key: "daily_paise" | "weekly_paise" | "monthly_paise", rupees: string) =>
    setDraft(draft.map((r, j) => (j === i ? { ...r, [key]: Math.round(Number(rupees.replace(/[^\d.]/g, "") || 0) * 100) } : r)));

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const saved = await api<Rate[]>("/admin/promotions/rates", {
        method: "PUT",
        body: draft.map(({ placement, daily_paise, weekly_paise, monthly_paise }) => ({ placement, daily_paise, weekly_paise, monthly_paise })),
      });

      setDraft(saved);
      setMessage({ kind: "success", text: "Saved. New promotions use these rates." });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="mt-8">
      <div className="mb-4 flex items-center gap-2">
        <Timer className="size-5 text-brand-700" />
        <h2 className="font-semibold">Rate card</h2>
        <span className="text-sm text-muted">per district, before GST · Both placements get 15% off</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="text-left text-micro uppercase tracking-wide text-muted">
            <tr>
              <th className="pb-2 font-medium">Placement</th>
              <th className="pb-2 font-medium">Per day</th>
              <th className="pb-2 font-medium">Weekly pack</th>
              <th className="pb-2 font-medium">Monthly pack</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((r, i) => (
              <tr key={r.placement} className="border-t border-line">
                <td className="py-3 pr-4">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-micro text-muted">{r.description}</p>
                </td>
                {(["daily_paise", "weekly_paise", "monthly_paise"] as const).map((k) => (
                  <td key={k} className="py-3 pr-3">
                    {canEdit ? (
                      <span className="relative block w-28">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted">₹</span>
                        <input
                          aria-label={`${r.name} ${k.replace("_paise", "")}`}
                          inputMode="decimal"
                          value={r[k] / 100}
                          onChange={(e) => set(i, k, e.target.value)}
                          className="h-9 w-full rounded-md border border-line bg-surface pl-6 pr-2 text-sm tabular-nums focus:border-brand-600"
                        />
                      </span>
                    ) : (
                      <span className="tabular-nums">{inr(r[k])}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {message && (
        <div className="mt-3">
          <Alert kind={message.kind}>{message.text}</Alert>
        </div>
      )}
      {canEdit && (
        <div className="mt-4 flex justify-end">
          <Button loading={saving} onClick={save}>
            Save rates
          </Button>
        </div>
      )}
    </Card>
  );
}

function Stat({ icon: Icon, label, value, note }: { icon: typeof Radio; label: string; value: string; note: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-micro text-muted">{label}</p>
        <Icon className="size-4 text-brand-700" />
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-micro text-muted">{note}</p>
    </Card>
  );
}

function D({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-micro text-muted">{label}</dt>
      <dd className={mono ? "font-mono text-micro" : ""}>{value}</dd>
    </div>
  );
}
