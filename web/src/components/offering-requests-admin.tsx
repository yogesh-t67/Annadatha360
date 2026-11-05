"use client";

import { FileText, PackagePlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { can, useMe } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher, type Schemas } from "@/lib/api";
import { viewDocument } from "@/lib/vendor";

type Row = Schemas["OfferingRequestRow"];

const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/** Approved vendors asking to sell something new, with the licences they sent. Annadata decides on both at once. */
export function OfferingRequestsQueue() {
  const me = useMe();
  const reviewer = can(me, "vendors.review");
  const { mutate: refresh } = useSWRConfig();
  const { data: rows, mutate } = useSWR<Row[]>("/admin/offering-requests", fetcher);
  const [target, setTarget] = useState<{ row: Row; action: "approve" | "reject" } | null>(null);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (!rows || rows.length === 0) return null;

  function close() {
    setTarget(null);
    setChecked(false);
    setReason("");
    setProblem("");
  }

  async function decide() {
    if (!target) return;
    setBusy(true);
    setProblem("");
    try {
      const { row, action } = target;
      const body = action === "approve" ? { documents_checked: checked } : { reason };
      await api(`/admin/vendors/${row.vendor_id}/offerings/${row.code}/${action}`, { body });
      await Promise.all([mutate(), refresh("/admin/licences/summary")]);
      close();
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const needsCheck = (target?.row.licences.length ?? 0) > 0;

  return (
    <section id="requests" aria-labelledby="requests-heading" className="mb-8 overflow-hidden rounded-md border border-line bg-surface shadow-sm">
      <div className="flex items-center gap-3 border-b border-line bg-info-bg/60 px-5 py-3">
        <PackagePlus className="size-5 text-info" aria-hidden />
        <h2 id="requests-heading" className="text-caption font-bold text-info">
          {rows.length === 1 ? "1 vendor wants to sell more" : `${rows.length} requests to sell more`}
        </h2>
        <span className="ml-auto text-micro text-muted">Oldest first</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={`${r.vendor_id}-${r.code}`} className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-caption font-semibold">
                <Link href={`/admin/vendors/${r.vendor_id}`} className="hover:underline">
                  {r.vendor_name}
                </Link>{" "}
                <span className="font-normal text-muted">wants to sell</span> {r.name}
              </p>
              <p className="text-micro text-muted">Asked {date(r.requested_at)}</p>
              {r.licences.length === 0 ? (
                <p className="mt-1.5 text-micro text-muted">No licence needed.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {r.licences.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 text-micro">
                      <Badge tone="info">New licence</Badge>
                      <span>
                        {l.licence_name} · No. {l.number} · until {date(l.valid_until)}
                        {l.issuing_authority && ` · ${l.issuing_authority}`}
                      </span>
                      {l.document_id && (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                          onClick={() => viewDocument(l.document_id!).catch(() => setProblem("Couldn't open the file."))}
                        >
                          <FileText className="size-3.5" aria-hidden /> View copy
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {reviewer && (
              <div className="flex gap-2">
                <Button variant="secondary" className="h-9" onClick={() => setTarget({ row: r, action: "reject" })}>
                  Reject
                </Button>
                <Button className="h-9" onClick={() => setTarget({ row: r, action: "approve" })}>
                  Approve
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {problem && !target && (
        <div className="border-t border-line p-4">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
      <Dialog open={target !== null} onClose={close} title={target?.action === "approve" ? `Approve ${target?.row.name}` : `Reject ${target?.row.name}`}>
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {target?.action === "approve"
              ? `${target?.row.vendor_name} can list ${target?.row.name} as soon as you approve.${needsCheck ? " The licences sent with it are approved too." : ""}`
              : `${target?.row.vendor_name} sees your reason and can ask again.${needsCheck ? " The licences sent with it are refused too." : ""}`}
          </p>
          {problem && <Alert kind="error">{problem}</Alert>}
          {target?.action === "approve" ? (
            needsCheck && (
              <label className="flex items-start gap-2 rounded-sm border border-line bg-canvas p-3 text-sm">
                <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                I opened each licence copy, and the number, name and dates match.
              </label>
            )
          ) : (
            <TextAreaField label="Why not? (the vendor sees this)" required value={reason} onChange={(e) => setReason(e.target.value)} hint="At least 10 characters." />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant={target?.action === "approve" ? "primary" : "danger"}
              loading={busy}
              disabled={target?.action === "approve" ? needsCheck && !checked : reason.trim().length < 10}
              onClick={decide}
            >
              {target?.action === "approve" ? "Approve" : "Reject"}
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
