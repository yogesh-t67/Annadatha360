"use client";

import { ArrowLeft, ChevronRight, ImageOff, RotateCcw, Search, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";

import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, Card, PageTitle, SelectField, Spinner, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { type AdminListing, type AdminVendorProducts, KIND_LABELS, priceRange, UNIT_LABELS } from "@/lib/catalog";
import { mediaUrl, type VendorOptions, viewDocument } from "@/lib/vendor";

type Show = "all" | "removed" | "pending";

const SHOW_OPTIONS = [
  { value: "all", label: "All products" },
  { value: "removed", label: "Taken down" },
  { value: "pending", label: "Waiting for approval" },
];

function showParam(value: string | null): Show {
  return value === "pending" || value === "removed" ? value : "all";
}

/** Products, one vendor at a time: pick a vendor, then see and moderate only their products. */
function AdminListingsPage() {
  const search = useSearchParams();
  const vendor = search.get("vendor");
  const show = showParam(search.get("show"));
  return vendor ? <VendorProducts key={vendor} vendorId={vendor} initialShow={show} /> : <VendorPicker initialShow={show} />;
}

/** Every vendor that has listed something, with how many products it has in each state. */
function VendorPicker({ initialShow }: { initialShow: Show }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>(initialShow);
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (show === "removed") params.set("removed", "true");
  if (show === "pending") params.set("pending", "true");
  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const { data: rows, error } = useSWR<AdminVendorProducts[]>(`/admin/catalog/vendors?${params}`, fetcher, { keepPreviousData: true });
  const districtName = (code: string | null) => options?.districts.find((d) => d.code === code)?.name ?? null;

  return (
    <>
      <PageTitle title="Products" subtitle="Pick a vendor to see and check the products they have listed." />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="relative block">
          <span className="sr-only">Search vendors</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search vendor name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SelectField
          label="Show"
          className="[&_label]:sr-only"
          value={show}
          onChange={(e) => setShow(e.target.value as Show)}
          options={[
            { value: "all", label: "All vendors" },
            { value: "removed", label: "With taken-down products" },
            { value: "pending", label: "With products to approve" },
          ]}
        />
      </div>
      {error && <Alert kind="error">{error.message ?? "Couldn't load vendors."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && (
        <Card>
          <p className="text-sm text-muted">
            {show === "pending" ? "No products waiting for approval." : show === "removed" ? "No products taken down." : "No vendor has listed a product yet."}
          </p>
        </Card>
      )}
      {rows && rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-line">
            {rows.map((v) => {
              const district = districtName(v.district_code);
              return (
                <li key={v.vendor_id}>
                  <Link
                    href={`/admin/listings?vendor=${v.vendor_id}${show === "all" ? "" : `&show=${show}`}`}
                    className="flex items-center gap-4 px-5 py-4 hover:bg-canvas"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{v.vendor_name}</p>
                        {v.vendor_status !== "approved" && (
                          <Badge tone={v.vendor_status === "suspended" ? "danger" : "warning"}>
                            {v.vendor_status === "suspended" ? "Suspended" : v.vendor_status.replaceAll("_", " ")}
                          </Badge>
                        )}
                      </div>
                      {district && <p className="mt-0.5 truncate text-sm text-muted">{district}</p>}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                      <Badge>
                        {v.total} product{v.total === 1 ? "" : "s"}
                      </Badge>
                      {v.pending > 0 && <Badge tone="warning">{v.pending} to approve</Badge>}
                      {v.removed > 0 && <Badge tone="danger">{v.removed} taken down</Badge>}
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}

/** One vendor's products; take down anything wrong or misleading (no approval queue by default). */
function VendorProducts({ vendorId, initialShow }: { vendorId: string; initialShow: Show }) {
  const [category, setCategory] = useState("");
  const [district, setDistrict] = useState("");
  const [show, setShow] = useState<Show>(initialShow);
  const params = new URLSearchParams({ vendor: vendorId, limit: "200" });
  if (category) params.set("category", category);
  if (district) params.set("district", district);
  if (show === "removed") params.set("removed", "true");
  if (show === "pending") params.set("pending", "true");
  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const { data: vendors } = useSWR<AdminVendorProducts[]>("/admin/catalog/vendors", fetcher);
  const { data: rows, error, mutate } = useSWR<AdminListing[]>(`/admin/catalog/listings?${params}`, fetcher, { keepPreviousData: true });
  const summary = vendors?.find((v) => v.vendor_id === vendorId);
  const vendorName = summary?.vendor_name ?? rows?.[0]?.vendor_name ?? "Vendor";
  const [target, setTarget] = useState<AdminListing | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const replace = (updated: AdminListing) => mutate(rows?.map((r) => (r.id === updated.id ? updated : r)), { revalidate: false });

  async function takeDown() {
    if (!target) return;
    setBusy(true);
    setProblem("");
    try {
      replace(await api<AdminListing>(`/admin/catalog/listings/${target.id}/remove`, { body: { reason } }));
      setTarget(null);
      setReason("");
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function act(listing: AdminListing, action: "restore" | "approve") {
    setProblem("");
    try {
      replace(await api<AdminListing>(`/admin/catalog/listings/${listing.id}/${action}`, { method: "POST" }));
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    }
  }

  return (
    <>
      <Link href="/admin/listings" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All vendors
      </Link>
      <PageTitle
        eyebrow="Products"
        title={vendorName}
        subtitle={
          <>
            {summary ? `${summary.total} product${summary.total === 1 ? "" : "s"} listed. ` : ""}
            Take down anything wrong or misleading.{" "}
            <Link href={`/admin/vendors/${vendorId}`} className="text-brand-700 hover:underline">
              Vendor profile
            </Link>
          </>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Show"
          className="[&_label]:sr-only"
          value={show}
          onChange={(e) => setShow(e.target.value as Show)}
          options={SHOW_OPTIONS}
        />
        <SelectField
          label="Category"
          className="[&_label]:sr-only"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="All categories"
          options={(options?.capabilities ?? []).map((c) => ({ value: c.code, label: c.name }))}
        />
        <SelectField
          label="District"
          className="[&_label]:sr-only"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          placeholder="All districts"
          options={(options?.districts ?? []).map((d) => ({ value: d.code, label: `${d.name} (${d.state})` }))}
        />
      </div>
      {problem && (
        <div className="mb-4">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
      {error && <Alert kind="error">{error.message ?? "Couldn't load products."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No products here.</p>
        </Card>
      )}
      {rows && rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-line">
            {rows.map((l) => (
              <li key={l.id} className="flex gap-4 px-5 py-4">
                <div className="size-14 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                  {l.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- vendor photos served by our API
                    <img src={mediaUrl(l.images[0].url)} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted">
                      <ImageOff className="size-4" aria-hidden />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{l.name.en}</p>
                    {l.visible_to_farmers ? <Badge tone="success">Visible</Badge> : <Badge tone={l.removed ? "danger" : "warning"}>{l.removed ? "Taken down" : "Hidden"}</Badge>}
                  </div>
                  <p className="text-micro text-muted">
                    {KIND_LABELS[l.kind]} · {l.item_type_name ?? l.category_name}
                    {l.brand && ` · ${l.brand}`}
                  </p>
                  <p className="mt-0.5 text-sm">
                    {l.enquiry_only ? "Enquiry only" : priceRange(l)} <span className="text-micro text-muted">{UNIT_LABELS[l.variants[0]?.unit] ?? ""}</span>
                  </p>
                  {Object.keys(l.attributes).length > 0 && (
                    <p className="mt-0.5 text-micro text-muted">
                      {Object.entries(l.attributes).map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`).join(" · ")}
                    </p>
                  )}
                  {(l.product_licence_number || l.marketing_approval_document || l.quality_report_document || l.label_image) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro">
                      {l.product_licence_number && <span className="text-muted">Licence no. <span className="font-mono text-ink">{l.product_licence_number}</span></span>}
                      {l.label_image && (
                        <a href={mediaUrl(l.label_image.url)} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                          Label image
                        </a>
                      )}
                      {l.marketing_approval_document && (
                        <button type="button" className="text-brand-700 hover:underline" onClick={() => viewDocument(l.marketing_approval_document!.id)}>
                          Marketing approval
                        </button>
                      )}
                      {l.quality_report_document && (
                        <button type="button" className="text-brand-700 hover:underline" onClick={() => viewDocument(l.quality_report_document!.id)}>
                          Quality report
                        </button>
                      )}
                    </div>
                  )}
                  {l.hidden_reason && !l.visible_to_farmers && <p className="mt-1 text-micro text-muted">{l.hidden_reason}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  {l.removed ? (
                    <Button variant="secondary" className="h-8 text-micro" onClick={() => act(l, "restore")}>
                      <RotateCcw className="size-3.5" /> Restore
                    </Button>
                  ) : (
                    <Button variant="secondary" className="h-8 text-micro text-danger" onClick={() => setTarget(l)}>
                      <ShieldAlert className="size-3.5" /> Take down
                    </Button>
                  )}
                  {l.approval_status === "pending" && (
                    <Button className="h-8 text-micro" onClick={() => act(l, "approve")}>
                      Approve
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Dialog open={target !== null} onClose={() => setTarget(null)} title="Take down product">
        <div className="space-y-4">
          <p className="text-sm text-muted">
            “{target?.name.en}” by {target?.vendor_name} will be hidden from farmers. The vendor is emailed the reason and
            can&apos;t bring it back themselves.
          </p>
          <TextAreaField
            label="Reason (the vendor sees this)" required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="At least 10 characters, e.g. “Photo shows a different brand.”"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 10} onClick={takeDown}>
              Take down
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** useSearchParams needs a Suspense boundary; the dashboard links here with ?show=… and vendor rows with ?vendor=… */
export default function Page() {
  return (
    <Suspense>
      <AdminListingsPage />
    </Suspense>
  );
}
