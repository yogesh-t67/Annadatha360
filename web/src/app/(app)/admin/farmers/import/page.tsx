"use client";

import clsx from "clsx";
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Phone, Upload } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, ButtonLink, Card, PageTitle, Panel, SelectField, Tabs, type Tone } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { day, type FarmerImport, type ImportPreview, type ImportRow, phoneText, telHref } from "@/lib/farmers";
import { STATE_NAMES, type VendorOptions } from "@/lib/vendor";

const STATUS: Record<ImportRow["status"], { label: string; tone: Tone }> = {
  new: { label: "New", tone: "success" },
  update: { label: "Update", tone: "info" },
  no_login: { label: "No login yet", tone: "warning" },
  error: { label: "Error", tone: "danger" },
  skip: { label: "Skipped", tone: "neutral" },
};

type Filter = "all" | "error" | "warning" | "new" | "update" | "no_login";
const SHOWN = 200;

const warned = (r: ImportRow) => (r.status === "new" || r.status === "update") && r.messages.length > 0;

/** Kisan Sabha card lists from Excel: check the file, see every row's fate, then save. */
export default function ImportFarmersPage() {
  const me = useMe();
  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const { data: history, mutate: reloadHistory } = useSWR<FarmerImport[]>("/admin/farmers/imports", fetcher);

  const [district, setDistrict] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [saved, setSaved] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);

  const districtOptions = (["AP", "TG"] as const).flatMap((s) =>
    (options?.districts ?? []).filter((d) => d.state === s).map((d) => ({ value: d.code, label: `${d.name} (${STATE_NAMES[s]})` })),
  );

  async function send(save: boolean): Promise<ImportPreview | null> {
    if (!file || !district) return null;
    const form = new FormData();
    form.append("file", file);
    form.append("district_code", district);
    form.append("save", save ? "true" : "false");
    setBusy(true);
    setError("");
    try {
      return await api<ImportPreview>("/admin/farmers/import", { form });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't read the file.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function check(e: FormEvent) {
    e.preventDefault();
    const p = await send(false);
    if (p) setPreview(p);
  }

  async function doImport() {
    const p = await send(true);
    setConfirm(false);
    if (p) {
      setSaved(p);
      setPreview(null);
      reloadHistory();
    }
  }

  function startOver() {
    setPreview(null);
    setSaved(null);
    setFile(null);
    setError("");
    setInputKey((k) => k + 1);
  }

  if (!can(me, "farmers.edit")) return <Alert kind="error">You don&apos;t have permission to import farmers.</Alert>;

  return (
    <>
      <Link href="/admin/farmers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Farmers
      </Link>
      <PageTitle title="Import farmers" subtitle="From a Kisan Sabha card list in Excel (.xlsx)" />

      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      {!preview && !saved && (
        <Card className="max-w-2xl">
          <form onSubmit={check} className="space-y-4">
            <SelectField
              label="District"
              required
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder={options ? "Choose the district of this list" : "Loading…"}
              options={districtOptions}
            />
            <div className="space-y-1.5">
              <label htmlFor="farmer-file" className="block text-caption font-medium">
                Excel file <span className="text-danger">*</span>
              </label>
              <input
                key={inputKey}
                id="farmer-file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm file:mr-3 file:h-10 file:rounded-sm file:border file:border-line file:bg-surface file:px-4 file:font-medium hover:file:bg-canvas"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={busy} disabled={!district || !file}>
                <FileSpreadsheet className="size-4" aria-hidden /> Check file
              </Button>
            </div>
          </form>
        </Card>
      )}

      {preview && (
        <PreviewView
          preview={preview}
          fileName={file?.name ?? ""}
          busy={busy}
          onImport={() => setConfirm(true)}
          onStartOver={startOver}
        />
      )}

      {saved && <Result saved={saved} onStartOver={startOver} />}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title={`Import ${preview ? preview.summary.new + preview.summary.update + preview.summary.no_login : 0} farmers?`}>
        {preview && (
          <>
            <p className="mb-4 text-sm text-muted">
              {preview.summary.new} new and {preview.summary.update} updated farmers in {preview.district}.
              {preview.summary.no_login > 0 &&
                ` ${preview.summary.no_login} without a usable phone are imported without app login; fix their number on the profile to give them one.`}
              {preview.summary.error > 0 && ` ${preview.summary.error} row${preview.summary.error === 1 ? "" : "s"} with errors will be skipped.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button onClick={doImport} loading={busy}>
                Import
              </Button>
            </div>
          </>
        )}
      </Dialog>

      <div className="mt-8">
        <Panel title="Recent imports" flush>
          {!history || history.length === 0 ? (
            <p className="px-5 pb-4 text-sm text-muted">{history ? "No imports yet." : "Loading…"}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-micro font-semibold uppercase tracking-wide text-muted">
                    <th className="px-5 py-2">File</th>
                    <th className="px-3 py-2">District</th>
                    <th className="px-3 py-2">By</th>
                    <th className="px-3 py-2">When</th>
                    <th className="px-3 py-2 text-right">Rows</th>
                    <th className="px-3 py-2 text-right">New</th>
                    <th className="px-3 py-2 text-right">Updated</th>
                    <th className="px-5 py-2 text-right">Skipped</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {history.map((i) => (
                    <tr key={i.id}>
                      <td className="max-w-[16rem] truncate px-5 py-2">{i.filename}</td>
                      <td className="px-3 py-2">
                        <Link href={`/admin/farmers?district=${encodeURIComponent(i.district)}`} className="text-brand-700 hover:underline">
                          {i.district}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-muted">{i.uploaded_by ?? "–"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{day(i.created_at)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{i.rows}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{i.created}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{i.updated}</td>
                      <td className="px-5 py-2 text-right tabular-nums">{i.skipped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

function PreviewView({
  preview,
  fileName,
  busy,
  onImport,
  onStartOver,
}: {
  preview: ImportPreview;
  fileName: string;
  busy: boolean;
  onImport: () => void;
  onStartOver: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(SHOWN);
  const s = preview.summary;
  const toImport = s.new + s.update + s.no_login;

  const rows = preview.rows.filter((r) =>
    filter === "all" ? true : filter === "warning" ? warned(r) : r.status === filter,
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm">
          <span className="font-medium">{fileName}</span> <span className="text-muted">· {preview.district}</span>
        </span>
        <Badge tone="success">{s.new} new</Badge>
        <Badge tone="info">{s.update} update</Badge>
        {s.no_login > 0 && <Badge tone="warning">{s.no_login} no login yet</Badge>}
        <Badge tone={s.error ? "danger" : "neutral"}>{s.error} errors</Badge>
        <Badge>{s.skip} skipped</Badge>
        <Badge tone={s.warnings ? "warning" : "neutral"}>{s.warnings} with warnings</Badge>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <Button onClick={onImport} disabled={toImport === 0 || busy}>
          <Upload className="size-4" aria-hidden /> Import {toImport} farmer{toImport === 1 ? "" : "s"}
        </Button>
        <Button variant="secondary" onClick={() => downloadProblems(preview, fileName)} disabled={s.error + s.warnings === 0}>
          <Download className="size-4" aria-hidden /> Download problem rows (CSV)
        </Button>
        <Button variant="ghost" onClick={onStartOver}>
          Choose another file
        </Button>
      </div>

      {preview.villages.length > 0 && (
        <Panel title={`Villages in the file (${preview.villages.length})`} flush className="mb-6">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-micro font-semibold uppercase tracking-wide text-muted">
                  <th className="px-5 py-2">Title in the file</th>
                  <th className="px-3 py-2">Village</th>
                  <th className="px-3 py-2">Mandal</th>
                  <th className="px-3 py-2">Coordinator</th>
                  <th className="px-5 py-2 text-right">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {preview.villages.map((v, i) => (
                  <tr key={i}>
                    <td className="px-5 py-2 text-muted">{v.title ?? "–"}</td>
                    <td className="px-3 py-2">{v.village ?? <span className="text-muted">–</span>}</td>
                    <td className="px-3 py-2">{v.mandal ?? <Badge tone="warning">not matched</Badge>}</td>
                    <td className="px-3 py-2">
                      {v.coordinator_name ?? <span className="text-muted">–</span>}
                      {v.coordinator_phone && (
                        <a href={telHref(v.coordinator_phone)} className="ml-2 inline-flex items-center gap-0.5 text-brand-700 hover:underline">
                          <Phone className="size-3" aria-hidden />
                          {phoneText(v.coordinator_phone)}
                        </a>
                      )}
                    </td>
                    <td className="px-5 py-2 text-right tabular-nums">{v.rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="mb-3">
        <Tabs<Filter>
          label="Rows"
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setShown(SHOWN);
          }}
          tabs={[
            { value: "all", label: "All", count: preview.rows.length },
            { value: "error", label: "Errors", count: s.error, alert: true },
            { value: "warning", label: "Warnings", count: s.warnings },
            { value: "new", label: "New", count: s.new },
            { value: "update", label: "Update", count: s.update },
            { value: "no_login", label: "No login yet", count: s.no_login },
          ]}
        />
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[68rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-micro font-semibold uppercase tracking-wide text-muted">
              <th className="px-4 py-2.5 text-right">Row</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Card no.</th>
              <th className="px-3 py-2.5">Name</th>
              <th className="px-3 py-2.5">Phone</th>
              <th className="px-3 py-2.5">Aadhaar</th>
              <th className="px-3 py-2.5">Crop</th>
              <th className="px-3 py-2.5 text-right">Family</th>
              <th className="px-3 py-2.5">Village</th>
              <th className="px-4 py-2.5">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-6 text-center text-muted">
                  No rows here.
                </td>
              </tr>
            )}
            {rows.slice(0, shown).map((r) => (
              <tr key={r.row} className={clsx("align-top", r.status === "error" && "bg-danger-bg/40")}>
                <td className="px-4 py-2 text-right tabular-nums text-muted">{r.row}</td>
                <td className="px-3 py-2">
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.card_number ?? "–"}</td>
                <td className="px-3 py-2">
                  {r.farmer_id ? (
                    <Link href={`/admin/farmers/${r.farmer_id}`} className="hover:underline">
                      {r.name ?? "–"}
                    </Link>
                  ) : (
                    (r.name ?? "–")
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.phone ? phoneText(r.phone) : "–"}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {r.aadhaar ?? "–"}
                  {r.aadhaar && r.aadhaar_valid === false && (
                    <span className="ml-1.5">
                      <Badge tone="warning">check</Badge>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">{r.crop ?? "–"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.family_members ?? "–"}</td>
                <td className="px-3 py-2">
                  {r.village ?? r.village_input ?? "–"}
                  {r.mandal && <span className="block text-micro text-muted">{r.mandal}</span>}
                </td>
                <td className="px-4 py-2">
                  {r.messages.length > 0 ? (
                    <ul className={clsx("space-y-0.5 text-micro", r.status === "error" ? "text-danger" : "text-warning")}>
                      {r.messages.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {rows.length > shown && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setShown((n) => n + SHOWN)}>
            Show more ({rows.length - shown} left)
          </Button>
        </div>
      )}
    </>
  );
}

function Result({ saved, onStartOver }: { saved: ImportPreview; onStartOver: () => void }) {
  const s = saved.summary;
  return (
    <Card className="max-w-2xl">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
        <div className="min-w-0">
          <h2 className="font-display text-h2 font-bold">Imported</h2>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["New farmers", s.new],
                ["Updated", s.update],
                ["Skipped", s.error + s.skip],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-md bg-canvas px-4 py-2">
                <dd className="font-display text-h2 font-bold tabular-nums">{n}</dd>
                <dt className="text-micro text-muted">{label}</dt>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href={`/admin/farmers?district=${encodeURIComponent(saved.district)}`}>Farmers in {saved.district}</ButtonLink>
            <Button variant="secondary" onClick={onStartOver}>
              Import another file
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Error and warning rows as a CSV, to send back to whoever keeps the list. */
function downloadProblems(preview: ImportPreview, fileName: string) {
  const cell = (v: string | number | null) => {
    const t = v == null ? "" : String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [["Row", "Status", "Card no.", "Name", "Phone", "Problems"].join(",")];
  for (const r of preview.rows) {
    if (r.status !== "error" && r.status !== "no_login" && !warned(r)) continue;
    lines.push([r.row, STATUS[r.status].label, r.card_number, r.name, r.phone, r.messages.join("; ")].map(cell).join(","));
  }
  // The BOM makes Excel read Telugu names correctly.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName.replace(/\.xlsx$/i, "") || "farmers"}-problems.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
