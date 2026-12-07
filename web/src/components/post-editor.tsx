"use client";

import { ImagePlus, Languages, Newspaper, Sprout, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { DistrictPicker } from "@/components/district-picker";
import { Alert, Button, Field, FieldLabel, SelectField, TextAreaField } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { type AdminPost, KIND_LABEL, payload, type PostInput, type PostOptions, STAGES } from "@/lib/posts";
import { mediaUrl } from "@/lib/vendor";

/**
 * Writing or changing a news item or success story. English is required; Telugu can be typed or suggested (the
 * suggestion fills the Telugu boxes for the admin to check). Saving sends it for approval.
 */
export function PostEditor({
  initial,
  postId,
  imageUrl: initialImageUrl,
  options,
  onSaved,
  onCancel,
}: {
  initial: PostInput;
  postId?: string;
  imageUrl?: string | null;
  options: PostOptions;
  onSaved: (post: AdminPost) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState<PostInput>(initial);
  const [imageUrl, setImageUrl] = useState<string | null>(initialImageUrl ?? null);
  const [everywhere, setEverywhere] = useState(initial.district_codes.length === 0);
  const [busy, setBusy] = useState<"" | "save" | "image" | "telugu">("");
  const [error, setError] = useState("");
  const [teluguNote, setTeluguNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<PostInput>) => setV((old) => ({ ...old, ...patch }));
  const story = v.kind === "story";

  async function upload(f: File | undefined) {
    if (!f) return;
    setBusy("image");
    setError("");
    try {
      const form = new FormData();
      form.append("file", f);
      const img = await api<{ key: string; url: string }>("/admin/posts/image", { form });
      set({ image_key: img.key });
      setImageUrl(img.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setBusy("");
      if (file.current) file.current.value = "";
    }
  }

  async function suggestTelugu() {
    setBusy("telugu");
    setTeluguNote("");
    try {
      const got = await api<{ title: string | null; summary: string | null; body: string | null }>("/admin/posts/translate", {
        body: { title: v.title_en, summary: v.summary_en, body: v.body_en },
      });
      set({ title_te: got.title ?? v.title_te, summary_te: got.summary ?? v.summary_te, body_te: got.body ?? v.body_te });
      setTeluguNote("Telugu filled in. Read it through and correct anything before saving.");
    } catch (err) {
      setTeluguNote(err instanceof ApiError ? err.message : "Couldn't get a suggestion. Type the Telugu instead.");
    } finally {
      setBusy("");
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save");
    setError("");
    try {
      const body = payload({ ...v, district_codes: everywhere ? [] : v.district_codes });
      const saved = await api<AdminPost>(postId ? `/admin/posts/${postId}` : "/admin/posts", {
        method: postId ? "PUT" : "POST",
        body,
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy("");
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      {!postId && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind">
          {(["news", "story"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={v.kind === k}
              onClick={() => set({ kind: k })}
              className={`flex items-center gap-2 rounded-md border px-3 py-2.5 text-left text-body font-medium ${
                v.kind === k ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line hover:bg-canvas"
              }`}
            >
              {k === "news" ? <Newspaper className="size-4" aria-hidden /> : <Sprout className="size-4" aria-hidden />}
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_15rem]">
        <div className="space-y-4">
          <Field label="Title (English)" required maxLength={120} value={v.title_en} onChange={(e) => set({ title_en: e.target.value })} />
          <TextAreaField
            label="Short summary (English)"
            hint="One or two lines, shown on the card in the app."
            required
            rows={2}
            maxLength={240}
            value={v.summary_en}
            onChange={(e) => set({ summary_en: e.target.value })}
          />
          <TextAreaField
            label="Full text (English)"
            hint="Plain text. Leave an empty line between paragraphs."
            required
            rows={7}
            maxLength={6000}
            value={v.body_en}
            onChange={(e) => set({ body_en: e.target.value })}
          />

          <div className="space-y-3 rounded-md border border-line bg-canvas p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-body font-medium">Telugu</p>
              <Button
                type="button"
                variant="secondary"
                className="h-9 text-caption"
                loading={busy === "telugu"}
                disabled={!v.title_en.trim() || !!busy}
                onClick={suggestTelugu}
              >
                <Languages className="size-4" aria-hidden /> Suggest Telugu
              </Button>
            </div>
            {teluguNote && <p className="text-caption text-muted">{teluguNote}</p>}
            <Field label="Title (Telugu)" optional maxLength={160} value={v.title_te} onChange={(e) => set({ title_te: e.target.value })} />
            <TextAreaField label="Short summary (Telugu)" optional rows={2} maxLength={320} value={v.summary_te} onChange={(e) => set({ summary_te: e.target.value })} />
            <TextAreaField label="Full text (Telugu)" optional rows={6} maxLength={8000} value={v.body_te} onChange={(e) => set({ body_te: e.target.value })} />
            <p className="text-caption text-muted">A box left empty shows the English to Telugu readers.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <FieldLabel optional>Cover picture</FieldLabel>
            <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-md border border-dashed border-line bg-canvas">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- picture served by our API
                <img src={mediaUrl(imageUrl)} alt="" className="size-full object-cover" />
              ) : (
                <ImagePlus className="size-8 text-muted" aria-hidden />
              )}
            </div>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="h-9 flex-1 text-caption" loading={busy === "image"} onClick={() => file.current?.click()}>
                {imageUrl ? "Change" : "Upload"}
              </Button>
              {imageUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 text-caption"
                  aria-label="Remove picture"
                  onClick={() => {
                    set({ image_key: null });
                    setImageUrl(null);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            <p className="text-caption text-muted">JPG, PNG or WebP. Wide pictures look best.</p>
          </div>

          <SelectField
            label="About crop"
            optional
            value={v.crop_code}
            onChange={(e) => set({ crop_code: e.target.value, stages: e.target.value ? v.stages : [] })}
            placeholder="Any crop"
            options={options.crops.map((c) => ({ value: c.code, label: c.name }))}
          />
          {v.crop_code ? (
            <fieldset className="space-y-2">
              <legend className="text-body font-medium">
                Crop stage <span className="font-normal text-muted">(optional)</span>
              </legend>
              <p className="text-caption text-muted">
                Only farmers whose crop is at a ticked stage see it. Tick none for every stage.
              </p>
              <div className="flex flex-wrap gap-2">
                {STAGES.map((s) => {
                  const on = v.stages.includes(s.code);
                  return (
                    <button
                      key={s.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ stages: on ? v.stages.filter((x) => x !== s.code) : [...v.stages, s.code] })}
                      className={`rounded-full border px-3 py-1 text-body ${on ? "border-brand-600 bg-brand-50 font-medium text-brand-800" : "border-line bg-surface hover:border-brand-600"}`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          <Field
            label="Last day in the app"
            optional
            type="date"
            hint="Leave empty to keep it until you take it down."
            value={v.expires_on}
            onChange={(e) => set({ expires_on: e.target.value })}
          />
        </div>
      </div>

      {story ? (
        <div className="space-y-4 rounded-md border border-line p-4">
          <p className="text-body font-medium">The farmer</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Farmer's name"
              hint="First name is enough. Never a phone number."
              required
              maxLength={80}
              value={v.farmer_name}
              onChange={(e) => set({ farmer_name: e.target.value })}
            />
            <Field label="Village / district" required maxLength={120} placeholder="Tenali, Guntur" value={v.farmer_place} onChange={(e) => set({ farmer_place: e.target.value })} />
          </div>
          <TextAreaField
            label="Farmer's consent"
            hint="Who agreed to share their story and photo, when, and how (signed form, recorded call). Only the team sees this."
            required
            rows={2}
            maxLength={300}
            value={v.consent_note}
            onChange={(e) => set({ consent_note: e.target.value })}
          />
        </div>
      ) : (
        <div className="grid gap-4 rounded-md border border-line p-4 sm:grid-cols-2">
          <Field
            label="Source"
            hint="Where this news comes from: Dept. of Agriculture AP, ICAR, IMD…"
            required
            maxLength={120}
            value={v.source_name}
            onChange={(e) => set({ source_name: e.target.value })}
          />
          <Field
            label="Source link"
            optional
            type="url"
            placeholder="https://"
            maxLength={300}
            value={v.source_url}
            onChange={(e) => set({ source_url: e.target.value })}
          />
        </div>
      )}

      <div className="space-y-3 rounded-md border border-line p-4">
        <p className="text-body font-medium">Who sees it</p>
        <label className="flex items-center gap-2 text-body">
          <input type="radio" checked={everywhere} onChange={() => setEverywhere(true)} /> Farmers in every district
        </label>
        <label className="flex items-center gap-2 text-body">
          <input type="radio" checked={!everywhere} onChange={() => setEverywhere(false)} /> Only farmers in some districts
        </label>
        {!everywhere && <DistrictPicker districts={options.districts} value={v.district_codes} onChange={(codes) => set({ district_codes: codes })} />}
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={busy === "save"} disabled={!!busy && busy !== "save"}>
          Save and send for approval
        </Button>
      </div>
    </form>
  );
}
