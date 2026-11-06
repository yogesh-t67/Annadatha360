"use client";

import clsx from "clsx";
import {
  Camera,
  CheckCircle2,
  CircleAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { can, useMe } from "@/components/app-shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  PageTitle,
  Spinner,
} from "@/components/ui";
import { api, ApiError, type Schemas } from "@/lib/api";

type Aadhaar = Schemas["AadhaarOut"];
type Pan = Schemas["PanOut"];
type PanCheck = Schemas["PanCheckOut"];
type PanForm = { pan: string; name: string; father_name: string; dob: string };

const TABS = [
  { key: "aadhaar", label: "Aadhaar" },
  { key: "pan", label: "PAN" },
] as const;

/** Phone photos can be 5–10 MB (or HEIC on iPhones): send a JPEG of at most 3000 px instead. */
async function preparePhoto(file: File): Promise<Blob> {
  const usable = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (usable && file.size < 2_500_000) return file;
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.92),
    );
  } catch {
    return file; // the server explains if it can't read it
  }
}

async function send<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", await preparePhoto(file), "card.jpg");
  return api<T>(path, { form });
}

const message = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : "Couldn't reach the server. Try again.";

function PhotoPicker({
  busy,
  onPick,
}: {
  busy: boolean;
  onPick: (file: File) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same photo can be picked again
    if (file) onPick(file);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => camera.current?.click()} loading={busy}>
        {!busy && <Camera className="size-4" aria-hidden />} Take photo
      </Button>
      <Button
        variant="secondary"
        onClick={() => upload.current?.click()}
        disabled={busy}
      >
        <Upload className="size-4" aria-hidden /> Upload photo
      </Button>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={picked}
      />
      <input
        ref={upload}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={picked}
      />
    </div>
  );
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <dt className="text-micro font-medium uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-ink">{value || "–"}</dd>
    </div>
  );
}

function AadhaarResult({ data }: { data: Aadhaar }) {
  return (
    <div className="space-y-4">
      {data.signature === "verified" ? (
        <Alert kind="success">
          <strong>Verified by UIDAI.</strong> The QR&apos;s digital signature is
          genuine: these details are exactly what UIDAI issued. Check that the
          photo matches the person in front of you.
          <span className="mt-1 block text-micro opacity-80">
            Signed with: {data.signed_by}
          </span>
        </Alert>
      ) : data.signature === "unsigned" ? (
        <Alert kind="warning">
          <strong>Old-style QR, not signed.</strong> Cards printed before 2019
          carry a QR that anyone can make. Treat these details as unverified;
          ask for a recent e-Aadhaar or a reprinted card.
        </Alert>
      ) : (
        <Alert kind="warning">
          <strong>
            Read, but UIDAI&apos;s signature couldn&apos;t be confirmed.
          </strong>{" "}
          The card may be edited or fake, or signed with a UIDAI key we
          don&apos;t have yet. Compare every detail with the card carefully.
        </Alert>
      )}
      <div className="flex flex-col gap-6 sm:flex-row">
        {data.photo && (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL from the QR, not a hosted image
          <img
            src={data.photo}
            alt="Photo stored in the Aadhaar QR"
            className="h-40 w-32 shrink-0 rounded-md border border-line object-cover"
          />
        )}
        <dl className="grid flex-1 gap-4 sm:grid-cols-2">
          <Detail label="Name" value={data.name} />
          <Detail label="Aadhaar number" value={data.masked_number} />
          <Detail label="Date of birth" value={data.dob} />
          <Detail label="Gender" value={data.gender} />
          <Detail label="Care of" value={data.care_of} />
          <Detail
            label="District / State"
            value={[data.district, data.state].filter(Boolean).join(", ")}
          />
          <div className="sm:col-span-2">
            <Detail
              label="Address"
              value={[data.address, data.pincode].filter(Boolean).join(" – ")}
            />
          </div>
          {data.generated_at && (
            <Detail
              label="QR generated on"
              value={new Date(data.generated_at).toLocaleDateString("en-IN", {
                dateStyle: "medium",
              })}
            />
          )}
        </dl>
      </div>
    </div>
  );
}

function AadhaarTab({
  result,
  setResult,
}: {
  result: Aadhaar | null;
  setResult: (r: Aadhaar | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function read(file: File) {
    setBusy(true);
    setProblem("");
    setResult(null);
    try {
      setResult(await send<Aadhaar>("/admin/id-verify/aadhaar", file));
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="font-semibold text-ink">Scan the Aadhaar QR code</h2>
        <p className="mt-1 text-sm text-muted">
          Photograph the side with the large QR code (back of the card, or the
          e-Aadhaar printout): flat, in good light, QR filling most of the
          frame. The details come from the QR, signed by UIDAI — no typing, no
          guessing.
        </p>
      </div>
      <PhotoPicker busy={busy} onPick={read} />
      {busy && <Spinner label="Reading the QR code" />}
      {problem && <Alert kind="error">{problem}</Alert>}
      {result && <AadhaarResult data={result} />}
    </Card>
  );
}

function confidenceBadge(field: Pan["pan"]) {
  if (!field.value) return <Badge tone="danger">Not found</Badge>;
  return field.check ? (
    <Badge tone="warning">Check this</Badge>
  ) : (
    <Badge tone="success">{Math.round(field.confidence * 100)}% sure</Badge>
  );
}

function PanTab({
  result,
  setResult,
  form,
  setForm,
}: {
  result: Pan | null;
  setResult: (r: Pan | null) => void;
  form: PanForm;
  setForm: (f: PanForm) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [check, setCheck] = useState<PanCheck | null>(null);

  useEffect(
    () => () => void (preview && URL.revokeObjectURL(preview)),
    [preview],
  );

  async function read(file: File) {
    setBusy(true);
    setProblem("");
    setResult(null);
    setCheck(null);
    setPreview(URL.createObjectURL(file)); // stays in this browser tab, for comparing with what was read
    try {
      const r = await send<Pan>("/admin/id-verify/pan", file);
      setResult(r);
      setForm({
        pan: r.pan.value ?? "",
        name: r.name.value ?? "",
        father_name: r.father_name.value ?? "",
        dob: r.dob.value ?? "",
      });
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function recheck() {
    if (!form.pan) return setCheck(null);
    try {
      setCheck(
        await api<PanCheck>("/admin/id-verify/pan/check", {
          body: { pan: form.pan, name: form.name || null },
        }),
      );
    } catch {
      setCheck(null);
    }
  }

  const warnings = check ? check.warnings : (result?.warnings ?? []);
  const holder = check ? check.holder_type : result?.holder_type;
  const set =
    (key: keyof PanForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({
        ...form,
        [key]:
          key === "pan"
            ? e.target.value.toUpperCase().replace(/\s/g, "")
            : e.target.value,
      });

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="font-semibold text-ink">Read the PAN card</h2>
        <p className="mt-1 text-sm text-muted">
          Photograph the front of the card. Text is read on our own server with
          OCR (no AI); it can misread letters, so check each field against the
          card and correct it.
        </p>
      </div>
      <PhotoPicker busy={busy} onPick={read} />
      {busy && <Spinner label="Reading the card (a few seconds)" />}
      {problem && <Alert kind="error">{problem}</Alert>}
      {result && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- a local photo that never leaves this browser tab
            <img
              src={preview}
              alt="The PAN card photo"
              className="w-full rounded-md border border-line object-contain"
            />
          )}
          <div className="space-y-4">
            {(
              [
                ["pan", "PAN", result.pan],
                ["name", "Name", result.name],
                ["father_name", "Father's name", result.father_name],
                ["dob", "Date of birth (DD-MM-YYYY)", result.dob],
              ] as const
            ).map(([key, label, field]) => (
              <div
                key={key}
                className={clsx(
                  "rounded-md",
                  field.check && "bg-warning-bg/40 p-2 -m-2",
                )}
              >
                <div className="mb-1 flex justify-end">
                  {confidenceBadge(field)}
                </div>
                <Field
                  label={label}
                  value={form[key]}
                  onChange={set(key)}
                  onBlur={key === "pan" || key === "name" ? recheck : undefined}
                  hint={field.note ?? undefined}
                  maxLength={key === "pan" ? 10 : 80}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            ))}
            {holder && (
              <p className="text-sm text-muted">
                Holder type (4th letter):{" "}
                <span className="font-medium text-ink">{holder}</span>
              </p>
            )}
            {warnings.map((w) => (
              <Alert key={w} kind="warning">
                {w}
              </Alert>
            ))}
            <details className="text-sm text-muted">
              <summary className="cursor-pointer">
                Everything the OCR read ({result.lines.length} lines)
              </summary>
              <ul className="mt-2 space-y-0.5 font-mono text-micro">
                {result.lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      )}
    </Card>
  );
}

// --- Comparing the two cards -----------------------------------------------------------------------------------

const words = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Share of name words that agree; an initial ("K") counts as matching a word starting with it ("KONDA"). */
function nameAgreement(a: string, b: string) {
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length) return 0;
  const used = new Set<number>();
  let hits = 0;
  for (const w of x) {
    const j = y.findIndex(
      (v, i) =>
        !used.has(i) &&
        (v === w ||
          (w.length === 1 && v.startsWith(w)) ||
          (v.length === 1 && w.startsWith(v))),
    );
    if (j >= 0) {
      used.add(j);
      hits++;
    }
  }
  return hits / Math.max(x.length, y.length);
}

function CrossCheck({ aadhaar, pan }: { aadhaar: Aadhaar; pan: PanForm }) {
  const score = nameAgreement(aadhaar.name, pan.name);
  const name = score >= 0.99 ? "match" : score >= 0.5 ? "partial" : "different";
  const aDob = (aadhaar.dob ?? "").replaceAll("/", "-");
  const dob =
    !aDob || !pan.dob
      ? "unknown"
      : aDob === pan.dob || (aDob.length === 4 && pan.dob.endsWith(aDob))
        ? "match"
        : "different";
  const row = (label: string, state: string, detail: string) => (
    <li className="flex items-start gap-2">
      {state === "match" ? (
        <CheckCircle2
          className="mt-0.5 size-4 shrink-0 text-success"
          aria-hidden
        />
      ) : state === "different" ? (
        <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      ) : (
        <CircleAlert
          className="mt-0.5 size-4 shrink-0 text-warning"
          aria-hidden
        />
      )}
      <span>
        <span className="font-medium text-ink">{label}: </span>
        {detail}
      </span>
    </li>
  );
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold text-ink">Do the two cards agree?</h2>
      <ul className="space-y-2 text-sm text-muted">
        {row(
          "Name",
          name,
          name === "match"
            ? `same name (${aadhaar.name})`
            : name === "partial"
              ? `partly the same — Aadhaar "${aadhaar.name}", PAN "${pan.name}". Common with initials or a missing surname; check.`
              : `different — Aadhaar "${aadhaar.name}", PAN "${pan.name}"`,
        )}
        {row(
          "Date of birth",
          dob,
          dob === "unknown"
            ? "missing on one of the cards"
            : dob === "match"
              ? `same (${pan.dob})`
              : `Aadhaar ${aDob}, PAN ${pan.dob}`,
        )}
      </ul>
    </Card>
  );
}

export default function IdVerifyPage() {
  const me = useMe();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("aadhaar");
  const [aadhaar, setAadhaar] = useState<Aadhaar | null>(null);
  const [pan, setPan] = useState<Pan | null>(null);
  const [panForm, setPanForm] = useState<PanForm>({
    pan: "",
    name: "",
    father_name: "",
    dob: "",
  });

  if (!can(me, "id.verify")) {
    return (
      <Alert kind="error">Only Super Admins can use ID verification.</Alert>
    );
  }

  return (
    <>
      <PageTitle
        title="ID verification"
        subtitle="Check an Aadhaar or PAN card. Verify only: nothing on this page is saved."
        actions={
          (aadhaar || pan) && (
            <Button
              variant="secondary"
              onClick={() => {
                setAadhaar(null);
                setPan(null);
                setPanForm({ pan: "", name: "", father_name: "", dob: "" });
              }}
            >
              Clear all
            </Button>
          )
        }
      />
      <div
        role="tablist"
        aria-label="Card type"
        className="mb-4 flex gap-1 border-b border-line"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={clsx(
              "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium",
              tab === t.key
                ? "border-brand-600 text-brand-800"
                : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
            {(t.key === "aadhaar" ? aadhaar : pan) && (
              <CheckCircle2
                className="size-3.5 text-success"
                aria-label="read"
              />
            )}
          </button>
        ))}
      </div>
      <div className="space-y-4">
        {/* Both stay mounted so switching tabs keeps what was read. */}
        <div hidden={tab !== "aadhaar"}>
          <AadhaarTab result={aadhaar} setResult={setAadhaar} />
        </div>
        <div hidden={tab !== "pan"}>
          <PanTab
            result={pan}
            setResult={setPan}
            form={panForm}
            setForm={setPanForm}
          />
        </div>
        {aadhaar && pan && <CrossCheck aadhaar={aadhaar} pan={panForm} />}
        <p className="flex items-start gap-2 text-micro text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Photos are read in memory and thrown away; nothing is saved to the
          database or to storage. The audit log records only that you made a
          check, with the Aadhaar&apos;s last 4 digits or a masked PAN. Leaving
          or refreshing this page clears it.
        </p>
      </div>
    </>
  );
}
