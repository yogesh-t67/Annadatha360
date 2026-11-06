"use client";

import clsx from "clsx";
import { BadgeCheck, FileText, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import useSWR from "swr";

import { Dialog } from "@/components/dialog";
import { DocumentField } from "@/components/document-field";
import { OfferingRequests, requestsOf, SellMoreDialog } from "@/components/sell-more";
import { Alert, Badge, Button, EmptyState, Field, PageTitle, Spinner, RequiredNote } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { type DocumentRef, type Licence, type Vendor, type VendorOptions, viewDocument } from "@/lib/vendor";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function StatusBadge({ l }: { l: Licence }) {
  if (l.status === "pending_review") return <Badge tone="info">{l.is_renewal ? "Renewal being checked" : "Being checked"}</Badge>;
  if (l.status === "rejected") return <Badge tone="danger">{l.is_renewal ? "Renewal not accepted" : "Not accepted"}</Badge>;
  if (l.status === "superseded") return <Badge>Replaced by renewal</Badge>;
  if (l.expired) return <Badge tone="danger">Expired</Badge>;
  if (l.days_left <= 30) return <Badge tone="warning">{l.days_left} days left</Badge>;
  return <Badge tone="success">Valid</Badge>;
}

function RenewDialog({ licence, onClose, onDone }: { licence: Licence | null; onClose: () => void; onDone: (v: Vendor) => void }) {
  const [f, setF] = useState({ number: "", issuing_authority: licence?.issuing_authority ?? "", valid_from: "", valid_until: "" });
  const [doc, setDoc] = useState<DocumentRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!licence || !doc) return;
    setBusy(true);
    setError("");
    try {
      onDone(
        await api<Vendor>("/vendor/licences/renewals", {
          body: {
            licence_type: licence.licence_type,
            number: f.number,
            issuing_authority: f.issuing_authority || null,
            valid_from: f.valid_from || null,
            valid_until: f.valid_until,
            document_id: doc.id,
          },
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={licence !== null} onClose={onClose} title={`Renew: ${licence?.licence_name.split(" (")[0] ?? ""}`}>
      <form onSubmit={submit} className="space-y-4">
        <RequiredNote />
        <p className="text-sm text-muted">Annadata checks the new copy. Your listings stay as they are until it&apos;s approved.</p>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label="New licence number" required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
        <Field label="Issued by" optional value={f.issuing_authority} onChange={(e) => setF({ ...f, issuing_authority: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valid from" optional type="date" value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} />
          <Field label="Valid until" required type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} />
        </div>
        {licence && <DocumentField required label="Copy of the renewed licence" kind={licence.licence_type} value={doc} onChange={setDoc} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!f.number || !f.valid_until || !doc}>
            Send for checking
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function VendorLicencesPage() {
  const { data: vendor, error, mutate } = useSWR<Vendor>("/vendor", fetcher);
  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const [renewing, setRenewing] = useState<Licence | null>(null);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState("");

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load your licences."}</Alert>;
  if (!vendor) return <Spinner />;

  const approved = vendor.status === "approved" || vendor.status === "suspended";
  const canAsk = vendor.status === "approved" && !!options;
  const requestFor = (type: string) =>
    vendor.capabilities.find((c) => c.status === "pending" && options?.capabilities.find((o) => o.code === c.code)?.licences.includes(type));
  const open = (id: string) => viewDocument(id).catch(() => setProblem("Couldn't open the file."));

  // One card per licence type: the licence in force, any renewal sent for it, and older copies under "History".
  const types = [...new Set(vendor.licences.map((l) => l.licence_type))].map((type) => {
    const records = vendor.licences.filter((l) => l.licence_type === type).sort((a, b) => b.valid_until.localeCompare(a.valid_until));
    const current = records.find((l) => l.status === "valid") ?? records[0];
    const pending = records.find((l) => l.status === "pending_review" && l !== current);
    const refused = !pending ? records.find((l) => l.status === "rejected" && l.valid_until >= current.valid_until && l !== current) : undefined;
    const history = records.filter((l) => l !== current && l !== pending && l !== refused);
    return { type, current, pending, refused, history };
  });
  types.sort((a, b) => a.current.days_left - b.current.days_left);

  return (
    <>
      <PageTitle
        title="Licences"
        subtitle="We email you 30, 15, 7 and 1 day before a licence expires."
        actions={
          canAsk && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add a licence
            </Button>
          )
        }
      />
      {canAsk && requestsOf(vendor).length > 0 && (
        <div className="mb-5">
          <OfferingRequests vendor={vendor} onAskAgain={() => setAdding(true)} />
        </div>
      )}
      {!approved && (
        <div className="mb-4">
          <Alert kind="info">
            While your application is open, add or change licences in the <Link href="/vendor/application" className="underline">application form</Link>.
          </Alert>
        </div>
      )}
      {problem && (
        <div className="mb-4">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
      {types.length === 0 ? (
        <EmptyState
          icon={BadgeCheck}
          title="No licences on file"
          action={
            canAsk && (
              <Button onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Add a licence
              </Button>
            )
          }
        >
          Seeds, fertilisers and pesticides need a licence before you can list them.{" "}
          {canAsk ? (
            "Add one with what you want to start selling, and Annadata checks it."
          ) : (
            <>
              Add them in your{" "}
              <Link href="/vendor/application" className="font-semibold text-brand-700 underline">
                application
              </Link>
              .
            </>
          )}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {types.map(({ type, current: l, pending, refused, history }) => {
            const urgent = l.status === "valid" && !pending && (l.expired || l.days_left <= 30);
            const pct = l.expired || l.days_left <= 0 ? 100 : Math.max(4, Math.min(100, (l.days_left / 365) * 100));
            return (
              <li key={type} className={clsx("flex flex-col rounded-md border bg-surface p-5 shadow-sm", urgent ? "border-tint-sun-border" : "border-line")}>
                <div className="flex items-start gap-3">
                  <span className={clsx("flex size-10 shrink-0 items-center justify-center rounded-sm", urgent ? "bg-warning-bg text-warning" : "bg-brand-50 text-brand-700")}>
                    <BadgeCheck className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{l.licence_name}</p>
                    <p className="text-micro text-muted">
                      No. {l.number}
                      {l.issuing_authority && ` · ${l.issuing_authority}`}
                    </p>
                  </div>
                  <StatusBadge l={l} />
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-micro">
                    <span className="text-muted">Valid until</span>
                    <span className="font-semibold tabular-nums">
                      {date(l.valid_until)}
                      {l.status === "valid" && l.days_left > 0 && l.days_left <= 90 && <span className="font-normal text-muted"> · {l.days_left} days</span>}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-gray100" aria-hidden>
                    <div
                      className={clsx("h-full rounded-full", l.expired || l.days_left <= 0 ? "bg-danger" : l.days_left <= 30 ? "bg-accent" : "bg-brand-600")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {urgent && (
                  <p className="mt-3 text-micro text-warning">
                    {l.expired || l.days_left <= 0 ? "Listings that need this licence are hidden from farmers." : "When it expires, listings that need it are hidden from farmers."}
                  </p>
                )}
                {l.status === "pending_review" && !l.is_renewal && (
                  <p className="mt-3 rounded-sm bg-info-bg px-3 py-2 text-micro text-info">
                    Sent with your request to sell {requestFor(l.licence_type)?.name ?? "something new"}. Annadata checks them together.
                  </p>
                )}
                {pending && (
                  <p className="mt-3 rounded-sm bg-info-bg px-3 py-2 text-micro text-info">
                    Renewal sent (No. {pending.number}, valid until {date(pending.valid_until)}). Annadata is checking it.
                  </p>
                )}
                {refused && (
                  <p className="mt-3 rounded-sm bg-danger-bg px-3 py-2 text-micro text-danger">
                    Your renewal wasn&apos;t accepted{refused.review_reason ? `: ${refused.review_reason}` : "."} Please send it again.
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  {approved && l.status === "valid" && !pending && (
                    <Button variant={urgent || refused ? "primary" : "secondary"} className="h-9" onClick={() => setRenewing(l)}>
                      <RefreshCw className="size-4" /> Upload renewal
                    </Button>
                  )}
                  {l.document && (
                    <Button variant="ghost" className="h-9 px-3" onClick={() => open(l.document!.id)}>
                      <FileText className="size-4" /> View copy
                    </Button>
                  )}
                  {history.length > 0 && (
                    <details className="group ml-auto text-sm">
                      <summary className="cursor-pointer list-none rounded-sm px-2 py-1 text-muted hover:text-ink">
                        History ({history.length}) <span className="inline-block transition-transform group-open:rotate-180">▾</span>
                      </summary>
                      <ul className="mt-2 space-y-1.5">
                        {history.map((h) => (
                          <li key={h.id} className="flex flex-wrap items-center gap-2 text-micro text-muted">
                            No. {h.number} · until {date(h.valid_until)} <StatusBadge l={h} />
                            {h.document && (
                              <button type="button" className="text-brand-700 hover:underline" onClick={() => open(h.document!.id)}>
                                View
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {canAsk && (
        <SellMoreDialog
          key={adding ? "open" : "closed"}
          vendor={vendor}
          options={options!}
          open={adding}
          onClose={() => setAdding(false)}
          onDone={(v) => {
            setAdding(false);
            mutate(v, { revalidate: false });
          }}
        />
      )}
      <RenewDialog
        key={renewing?.id ?? "none"}
        licence={renewing}
        onClose={() => setRenewing(null)}
        onDone={(v) => {
          setRenewing(null);
          mutate(v, { revalidate: false });
        }}
      />
    </>
  );
}
