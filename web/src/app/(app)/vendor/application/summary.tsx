"use client";

import clsx from "clsx";
import {
  BadgeCheck,
  Building2,
  Clock,
  Eye,
  FileText,
  Landmark,
  MapPin,
  Package,
  Pencil,
  Plus,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { OfferingRequests, SellMoreDialog } from "@/components/sell-more";
import { Badge, Button } from "@/components/ui";
import { BUSINESS_TYPE_LABELS, type DocumentRef, GROUP_LABELS, type Vendor, type VendorOptions, viewDocument } from "@/lib/vendor";

import { AreasStep } from "./steps";

/**
 * The application once it's with Annadata or approved: the vendor's details as a read-only profile, in sections.
 * Only the districts can be changed here (any time after approval); everything else goes through Annadata support.
 */
export function ApplicationSummary({
  vendor,
  options,
  onSaved,
}: {
  vendor: Vendor;
  options: VendorOptions;
  onSaved: (v: Vendor) => void;
}) {
  const [editingAreas, setEditingAreas] = useState(false);
  const [asking, setAsking] = useState(false);
  const approved = vendor.status === "approved";
  const district = options.districts.find((d) => d.code === vendor.district_code);
  const groupOf = new Map(options.capabilities.map((c) => [c.code, c.group]));
  const offerGroups = Object.entries(
    // Once approved, only what Annadata approved; requests made later show below with where they stand.
    vendor.capabilities
      .filter((c) => !approved || c.status === "approved")
      .reduce<Record<string, string[]>>((acc, c) => {
      (acc[groupOf.get(c.code) ?? "other"] ??= []).push(c.name);
      return acc;
    }, {}),
  );
  const bank = vendor.bank_account;

  return (
    <div className="space-y-5">
      {/* Where things stand */}
      <div
        className={clsx(
          "flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-center sm:justify-between",
          approved ? "border-success/30 bg-success-bg" : "border-line bg-canvas",
        )}
      >
        <div className="flex items-start gap-3">
          <span
            className={clsx(
              "flex size-10 shrink-0 items-center justify-center rounded-full",
              approved ? "bg-success text-white" : "bg-brand-100 text-brand-700",
            )}
          >
            {approved ? <ShieldCheck className="size-5" /> : <Clock className="size-5" />}
          </span>
          <div>
            <p className="font-semibold text-ink">{approved ? "You're an approved vendor" : "Your application is being reviewed"}</p>
            <p className="text-sm text-muted">
              {approved
                ? "Farmers in your districts can see your products and services."
                : "Annadata is checking your details and documents. You'll get an email when it's decided."}
            </p>
          </div>
        </div>
        {approved && (
          <div className="flex shrink-0 gap-2">
            <Link href="/vendor/listings/new">
              <Button>
                <Plus className="size-4" /> Add a product
              </Button>
            </Link>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Business */}
        <Panel icon={Building2} title="Business details" className="xl:col-span-2">
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Item label="Business name (shown to farmers)" value={vendor.trade_name} />
            <Item label={vendor.kind === "business" ? "Legal name" : "Name on PAN"} value={vendor.legal_name} />
            <Item
              label="Type"
              value={
                vendor.kind === "business"
                  ? `Business · ${BUSINESS_TYPE_LABELS[vendor.business_type ?? ""] ?? vendor.business_type ?? ""}`
                  : "Individual"
              }
            />
            {vendor.kind === "business" && (
              <Item
                label="GSTIN"
                mono
                value={
                  vendor.gstin && (
                    <span className="inline-flex items-center gap-2">
                      {vendor.gstin}
                      {vendor.gstin_verified && (
                        <BadgeCheck className="size-4 text-success" aria-label="Verified with the GST portal" />
                      )}
                    </span>
                  )
                }
              />
            )}
            <Item label="PAN" mono value={vendor.pan} />
            <Item label="Phone" value={vendor.contact_phone} />
            <Item label="Email" value={vendor.contact_email} />
            <Item
              label="Corporate address"
              className="sm:col-span-2"
              value={[vendor.address_line, district?.name, vendor.pincode].filter(Boolean).join(", ")}
            />
            {vendor.is_manufacturer && (
              <Item
                label="Factory address"
                className="sm:col-span-2"
                value={[
                  vendor.factory_address_line,
                  options.districts.find((d) => d.code === vendor.factory_district_code)?.name,
                  vendor.factory_pincode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            )}
          </dl>
          <Docs
            docs={[
              vendor.kind === "business" ? ["GST certificate", vendor.gst_certificate_document] : null,
              ["PAN card", vendor.pan_card_document],
            ]}
          />
        </Panel>

        {/* Offerings */}
        <Panel
          icon={Package}
          title="What you offer"
          action={
            approved ? (
              <Button variant="secondary" className="h-8" onClick={() => setAsking(true)}>
                <Plus className="size-3.5" /> Sell something new
              </Button>
            ) : null
          }
        >
          {offerGroups.length ? (
            <div className="space-y-3">
              {offerGroups.map(([group, names]) => (
                <div key={group}>
                  <p className="mb-1.5 text-micro font-medium uppercase tracking-wide text-muted">{GROUP_LABELS[group] ?? group}</p>
                  <Chips items={names} />
                </div>
              ))}
            </div>
          ) : (
            <Empty>Nothing chosen.</Empty>
          )}
          {approved && (
            <div className="mt-4">
              <OfferingRequests vendor={vendor} onAskAgain={() => setAsking(true)} />
            </div>
          )}
        </Panel>

        {/* Districts */}
        <Panel
          icon={MapPin}
          title="Districts you serve"
          action={
            vendor.areas_editable && !editingAreas ? (
              <Button variant="secondary" className="h-8" onClick={() => setEditingAreas(true)}>
                <Pencil className="size-3.5" /> Change
              </Button>
            ) : null
          }
          className={editingAreas ? "xl:col-span-2" : undefined}
        >
          {editingAreas ? (
            <AreasStep
              vendor={vendor}
              options={options}
              locked={false}
              compact
              onSaved={onSaved}
              onNext={() => setEditingAreas(false)}
              onBack={() => setEditingAreas(false)}
              nextLabel="Save districts"
              backLabel="Cancel"
            />
          ) : vendor.service_areas.length ? (
            <Chips items={vendor.service_areas.map((a) => a.name)} icon />
          ) : (
            <Empty>No districts yet. Farmers won&apos;t see you until you choose at least one.</Empty>
          )}
        </Panel>

        {/* Bank */}
        <Panel icon={Landmark} title="Bank account">
          {bank ? (
            <>
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <Item label="Account holder" value={bank.holder_name} />
                <Item label="Account number" mono value={bank.account_masked} />
                <Item label="IFSC" mono value={bank.ifsc} />
                <Item label="Bank and branch" value={bank.bank_name ? `${bank.bank_name}, ${bank.branch}` : "Not looked up yet"} />
              </dl>
            </>
          ) : (
            <Empty>No bank account added.</Empty>
          )}
        </Panel>

        {/* Licences */}
        <Panel
          icon={ScrollText}
          title="Licences"
          action={
            approved ? (
              <Link href="/vendor/licences" className="text-sm font-medium text-brand-700 hover:underline">
                Manage and renew
              </Link>
            ) : null
          }
        >
          {vendor.licences.length ? (
            <ul className="divide-y divide-line">
              {vendor.licences.filter((l) => l.status !== "superseded").map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{l.licence_name}</p>
                    <p className="text-muted">
                      No. {l.number} · until{" "}
                      {new Date(l.valid_until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  {l.status === "pending_review" ? (
                    <Badge tone="info">Being checked</Badge>
                  ) : l.status === "rejected" ? (
                    <Badge tone="danger">Not accepted</Badge>
                  ) : l.expired ? (
                    <Badge tone="danger">Expired</Badge>
                  ) : l.days_left <= 30 ? (
                    <Badge tone="warning">{l.days_left} days left</Badge>
                  ) : (
                    <Badge tone="success">Valid</Badge>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No licences needed for what you offer.</Empty>
          )}
        </Panel>
      </div>

      {approved && (
        <SellMoreDialog
          key={asking ? "open" : "closed"}
          vendor={vendor}
          options={options}
          open={asking}
          onClose={() => setAsking(false)}
          onDone={(v) => {
            setAsking(false);
            onSaved(v);
          }}
        />
      )}

      <p className="text-center text-sm text-muted">
        {approved
          ? "You can change your districts at any time. To change other details, contact Annadata support."
          : "Details can't be changed while Annadata reviews them."}
      </p>
    </div>
  );
}

function Panel({
  icon: Icon,
  title,
  action,
  className,
  children,
}: {
  icon: typeof MapPin;
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={clsx("min-w-0 rounded-xl border border-line bg-surface p-5 shadow-sm", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Icon className="size-4" aria-hidden />
          </span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Item({ label, value, mono, className }: { label: string; value: ReactNode; mono?: boolean; className?: string }) {
  return (
    <div className={clsx("min-w-0", className)}>
      <dt className="text-micro font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className={clsx("mt-1 break-words text-sm text-ink", mono && "font-mono tracking-wide")}>{value || <span className="text-muted">—</span>}</dd>
    </div>
  );
}

function Chips({ items, icon }: { items: string[]; icon?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((name) => (
        <li key={name} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-sm">
          {icon && <MapPin className="size-3.5 text-brand-700" aria-hidden />}
          {name}
        </li>
      ))}
    </ul>
  );
}

function Docs({ docs }: { docs: ([string, DocumentRef | null | undefined] | null)[] }) {
  const [problem, setProblem] = useState("");
  const list = docs.filter((d): d is [string, DocumentRef | null | undefined] => d !== null);
  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="mb-2 text-micro font-medium uppercase tracking-wide text-muted">Documents</p>
      <div className="flex flex-wrap gap-2">
        {list.map(([label, doc]) =>
          doc ? (
            <button
              key={label}
              type="button"
              onClick={() => viewDocument(doc.id).catch(() => setProblem("Couldn't open the file."))}
              className="group inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:border-brand-600/50 hover:bg-canvas"
            >
              <FileText className="size-4 text-muted" aria-hidden />
              {label}
              <Eye className="size-4 text-brand-700 opacity-70 group-hover:opacity-100" aria-hidden />
            </button>
          ) : (
            <span key={label} className="inline-flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">
              <FileText className="size-4" aria-hidden />
              {label}: not uploaded
            </span>
          ),
        )}
      </div>
      {problem && <p className="mt-2 text-sm text-danger">{problem}</p>}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
