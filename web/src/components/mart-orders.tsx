"use client";

import { ChevronLeft, ChevronRight, PackageSearch, Search } from "lucide-react";
import { type FormEvent, useState } from "react";
import useSWR from "swr";

import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, EmptyState, SelectField, Skeleton, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import {
  FULFILMENT,
  type FulfilStep,
  type MartOrder,
  type MartOrderItem,
  type MartOrderPage,
  nextSteps,
  ORDER_STATUS,
  rs,
  SENDABLE,
} from "@/lib/mart";
import type { VendorOptions } from "@/lib/vendor";

export type OrdersScope = "admin" | "vendor";

const PAGE = 20;

const ADMIN_STATUS = [
  { value: "paid", label: "Paid" },
  { value: "confirmed", label: "Confirmed (pay on delivery)" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "pending_payment", label: "Waiting for payment" },
  { value: "cancelled", label: "Cancelled" },
  { value: "refund_pending", label: "Refund due" },
];
const VENDOR_STATUS = [
  { value: "pending", label: "To pack" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

function addressLine(a: MartOrder["address"]) {
  return [a.line1, a.village, a.mandal, a.district, a.pincode].filter(Boolean).join(", ");
}

/** Orders as a table with filters and paging; a row opens the order with its items and fulfilment controls. */
export function OrdersPanel({ scope }: { scope: OrdersScope }) {
  const admin = scope === "admin";
  const [status, setStatus] = useState("");
  const [vendor, setVendor] = useState("");
  const [district, setDistrict] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);

  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const { data: vendors } = useSWR<{ vendor_id: string; vendor_name: string }[]>(admin ? "/admin/catalog/vendors" : null, fetcher, {
    revalidateOnFocus: false,
  });

  const params = new URLSearchParams({ offset: String(page * PAGE), limit: String(PAGE) });
  if (status) params.set("status", status);
  if (admin && vendor) params.set("vendor", vendor);
  if (admin && district) params.set("district", district);
  if (admin && q.trim()) params.set("q", q.trim());
  const key = `/${scope}/mart/orders?${params}`;
  const { data, error, isLoading, mutate } = useSWR<MartOrderPage>(key, fetcher, { keepPreviousData: true });

  const reset = () => setPage(0);
  const open = data?.orders.find((o) => o.id === openId) ?? null;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;

  return (
    <div className="space-y-4">
      <div className={admin ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-3 sm:max-w-xs"}>
        <SelectField
          label={admin ? "Order status" : "Item status"}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            reset();
          }}
          placeholder="All"
          options={admin ? ADMIN_STATUS : VENDOR_STATUS}
        />
        {admin && (
          <>
            <SelectField
              label="Vendor"
              value={vendor}
              onChange={(e) => {
                setVendor(e.target.value);
                reset();
              }}
              placeholder="All vendors"
              options={(vendors ?? []).map((v) => ({ value: v.vendor_id, label: v.vendor_name }))}
            />
            <SelectField
              label="Delivered to"
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                reset();
              }}
              placeholder="All districts"
              options={(options?.districts ?? []).map((d) => ({ value: d.code, label: d.name }))}
            />
            <label className="block">
              <span className="mb-1.5 block text-body font-medium">Order number, farmer name or phone</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    reset();
                  }}
                />
              </span>
            </label>
          </>
        )}
      </div>

      {error && <Alert kind="error">Couldn&apos;t load the orders. Try again.</Alert>}
      {!data && isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-md" />
          ))}
        </div>
      ) : data && data.orders.length === 0 ? (
        <EmptyState icon={PackageSearch} title="No orders yet">
          {admin
            ? "Orders for vendors' products show here as farmers buy in AgriMart."
            : "When a farmer buys your products in AgriMart, the order shows here with the farmer's address and phone number."}
        </EmptyState>
      ) : data ? (
        <div className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="border-b border-line bg-canvas text-left text-micro uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">Order</th>
                  <th className="px-3 py-2 font-semibold">Farmer</th>
                  <th className="px-3 py-2 font-semibold">Delivered to</th>
                  <th className="px-3 py-2 font-semibold">Items</th>
                  <th className="px-3 py-2 text-right font-semibold">{admin ? "Total" : "Your items"}</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.orders.map((o) => (
                  <tr key={o.id} className="cursor-pointer align-top transition-colors hover:bg-canvas" onClick={() => setOpenId(o.id)}>
                    <td className="px-4 py-3">
                      <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setOpenId(o.id)}>
                        #{o.id}
                      </button>
                      <span className="block text-micro text-muted">{when(o.created_at)}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="block font-medium">{o.farmer_name ?? "Farmer"}</span>
                      <span className="block font-mono text-micro text-muted">{o.farmer_phone}</span>
                    </td>
                    <td className="px-3 py-3 text-muted">{o.district_name ?? "-"}</td>
                    <td className="px-3 py-3">
                      <span className="block max-w-56 truncate">{o.items.map((i) => `${i.name} (${i.pack}) × ${i.quantity}`).join(", ")}</span>
                      <span className="text-micro text-muted">{o.items.length === 1 ? "1 item" : `${o.items.length} items`}</span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold">{rs(admin ? o.total : (o.vendor_total ?? o.total))}</td>
                    <td className="px-4 py-3">
                      <Badge tone={ORDER_STATUS[o.status]?.tone ?? "neutral"}>{ORDER_STATUS[o.status]?.label ?? o.status}</Badge>
                      <span className="mt-1 block text-micro text-muted">{o.payment_method === "cod" ? "Pay on delivery" : "Paid online"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
            <span className="text-muted">
              {data.total.toLocaleString("en-IN")} order{data.total === 1 ? "" : "s"} · page {page + 1} of {pages}
            </span>
            <div className="flex gap-1">
              <Button variant="secondary" className="h-8 px-2" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
                <ChevronLeft className="size-4" />
              </Button>
              <Button variant="secondary" className="h-8 px-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Next page">
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Dialog open={open !== null} onClose={() => setOpenId(null)} title={open ? `Order #${open.id}` : "Order"} wide>
        {open && <OrderDetail order={open} scope={scope} onChanged={() => mutate()} />}
      </Dialog>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-micro text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

function OrderDetail({ order, scope, onChanged }: { order: MartOrder; scope: OrdersScope; onChanged: () => void }) {
  const admin = scope === "admin";
  const sendable = SENDABLE.has(order.status);
  return (
    <div className="space-y-5">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact label="Farmer">{order.farmer_name ?? "Farmer"}</Fact>
        <Fact label="Phone">
          <span className="font-mono">{order.farmer_phone}</span>
        </Fact>
        <Fact label="Delivery address">{addressLine(order.address) || "-"}</Fact>
        <Fact label="District">{order.district_name ?? "Not known"}</Fact>
        <Fact label="Placed">{when(order.created_at)}</Fact>
        <Fact label="Payment">
          {order.payment_method === "cod" ? "Cash on delivery" : "Online"}
          {order.paid_at ? `, paid ${when(order.paid_at)}` : ""}
        </Fact>
        <Fact label="Order status">
          <Badge tone={ORDER_STATUS[order.status]?.tone ?? "neutral"}>{ORDER_STATUS[order.status]?.label ?? order.status}</Badge>
        </Fact>
        <Fact label={admin ? "Order total" : "Your items"}>{rs(admin ? order.total : (order.vendor_total ?? order.total))}</Fact>
        {admin && (order.delivery_fee ?? 0) > 0 && <Fact label="Delivery fee (in the total)">{rs(order.delivery_fee ?? 0)}</Fact>}
      </dl>

      {!sendable && order.status !== "delivered" && (
        <Alert kind="info">
          {order.status === "pending_payment"
            ? "The farmer hasn't paid yet. Items can be packed and sent once the payment arrives."
            : "This order can't be fulfilled any more."}
        </Alert>
      )}

      <ul className="divide-y divide-line rounded-md border border-line">
        {order.items.map((item) => (
          <ItemRow key={item.id} item={item} scope={scope} disabled={!sendable} showVendor={admin} onChanged={onChanged} />
        ))}
      </ul>
    </div>
  );
}

function ItemRow({
  item,
  scope,
  disabled,
  showVendor,
  onChanged,
}: {
  item: MartOrderItem;
  scope: OrdersScope;
  disabled: boolean;
  showVendor: boolean;
  onChanged: () => void;
}) {
  const [step, setStep] = useState<FulfilStep | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const steps = nextSteps(item.fulfilment);
  const f = FULFILMENT[item.fulfilment];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!step) return;
    setBusy(true);
    setError("");
    try {
      await api(`/${scope}/mart/items/${item.id}/status`, { body: { status: step, note: note.trim() || null } });
      setStep("");
      setNote("");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{item.name}</p>
          <p className="text-micro text-muted">
            {item.pack} · {item.quantity} × {rs(item.unit_price)} = <span className="font-semibold text-ink">{rs(item.line_total)}</span>
            {showVendor && item.vendor_name ? ` · ${item.vendor_name}` : ""}
          </p>
        </div>
        <Badge tone={f.tone}>{f.label}</Badge>
      </div>
      {(item.shipped_at || item.delivered_at || item.note) && (
        <p className="text-micro text-muted">
          {item.shipped_at && `Shipped ${when(item.shipped_at)}. `}
          {item.delivered_at && `Delivered ${when(item.delivered_at)}. `}
          {item.note && `Note: ${item.note}`}
        </p>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      {steps.length > 0 && (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <SelectField
            label="Move to"
            value={step}
            disabled={disabled || busy}
            onChange={(e) => setStep(e.target.value as FulfilStep)}
            placeholder="Choose…"
            options={steps}
          />
          <TextAreaField label="Note" optional rows={1} value={note} disabled={disabled || busy} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sent by courier, tracking no." />
          <Button type="submit" loading={busy} disabled={disabled || !step} variant={step === "cancelled" ? "secondary" : "primary"}>
            Save
          </Button>
        </form>
      )}
    </li>
  );
}
