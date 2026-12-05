"use client";

import { Check, EyeOff, ImageOff, MapPin, Newspaper, Pencil, Plus, Sprout, Trash2, X } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";

import type { Me } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { PostEditor } from "@/components/post-editor";
import { Alert, Badge, Button, Card, EmptyState, PageTitle, Spinner, Tabs, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { type AdminPost, emptyInput, inputOf, KIND_LABEL, type PostKind, type PostOptions, postStatus } from "@/lib/posts";
import { fmtDate } from "@/lib/promotions";
import { mediaUrl } from "@/lib/vendor";

type Filter = "all" | "in_review" | "live" | "other";

export default function AdminPostsPage() {
  const [kind, setKind] = useState<PostKind>("news");
  const [filter, setFilter] = useState<Filter>("all");
  const { data: me } = useSWR<Me>("/me", fetcher, { revalidateOnFocus: false });
  const { data: rows, error, mutate } = useSWR<AdminPost[]>("/admin/posts", fetcher);
  const { data: options } = useSWR<PostOptions>("/admin/posts/options", fetcher, { revalidateOnFocus: false });
  const canApprove = !!me?.permissions.includes("posts.approve");

  const [editing, setEditing] = useState<AdminPost | "new" | null>(null);
  const [rejecting, setRejecting] = useState<AdminPost | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");

  const ofKind = rows?.filter((p) => p.kind === kind) ?? [];
  const waiting = (k: PostKind) => rows?.filter((p) => p.kind === k && p.status === "in_review").length ?? 0;
  const shown = ofKind.filter((p) =>
    filter === "all" ? true : filter === "in_review" ? p.status === "in_review" : filter === "live" ? p.live : p.status !== "in_review" && !p.live,
  );

  const replace = (p: AdminPost) => mutate((old) => [p, ...(old ?? []).filter((r) => r.id !== p.id)], { revalidate: false });

  async function act(p: AdminPost, action: "approve" | "archive" | "delete") {
    if (action === "delete" && !confirm(`Delete "${p.title.en}"? This can't be undone.`)) return;
    if (action === "archive" && !confirm(`Take "${p.title.en}" out of the app now?`)) return;
    setBusy(p.id + action);
    setActionError("");
    try {
      if (action === "delete") {
        await api(`/admin/posts/${p.id}`, { method: "DELETE" });
        mutate((old) => old?.filter((r) => r.id !== p.id), { revalidate: false });
      } else {
        replace(await api<AdminPost>(`/admin/posts/${p.id}/${action}`, { method: "POST" }));
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function reject() {
    if (!rejecting) return;
    setBusy("reject");
    setActionError("");
    try {
      replace(await api<AdminPost>(`/admin/posts/${rejecting.id}/reject`, { body: { reason: reason.trim() } }));
      setRejecting(null);
      setReason("");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't send it back.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <PageTitle
        title="News & stories"
        subtitle="What farmers read on the app's Home screen. Every post is approved before it goes in the app."
        actions={
          <Button onClick={() => setEditing("new")} disabled={!options}>
            <Plus className="size-4" aria-hidden /> Write a post
          </Button>
        }
      />

      <div className="mb-4 space-y-3">
        <Tabs
          label="Kind"
          value={kind}
          onChange={setKind}
          tabs={[
            { value: "news", label: "News", count: waiting("news") || undefined, alert: waiting("news") > 0 },
            { value: "story", label: "Success stories", count: waiting("story") || undefined, alert: waiting("story") > 0 },
          ]}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {(
            [
              ["all", "All"],
              ["in_review", "Waiting for approval"],
              ["live", "In the app"],
              ["other", "Sent back, taken down, expired"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`h-8 rounded-full border px-3 text-caption font-medium ${
                filter === value ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="mb-4">
          <Alert kind="error">{actionError}</Alert>
        </div>
      )}

      {error ? (
        <Alert kind="error">Couldn&apos;t load the posts. {error instanceof ApiError ? error.message : ""}</Alert>
      ) : !rows ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={kind === "news" ? Newspaper : Sprout}
          title={filter === "all" ? `No ${kind === "news" ? "news" : "success stories"} yet` : "Nothing here"}
          action={
            filter === "all" && (
              <Button onClick={() => setEditing("new")} disabled={!options}>
                <Plus className="size-4" aria-hidden /> Write the first one
              </Button>
            )
          }
        >
          {kind === "news"
            ? "Short news for farmers: procurement dates, weather warnings, scheme deadlines. Always say where it comes from."
            : "Real farmers who did well, told with their consent. They show on Home under “Success stories”."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {shown.map((p) => {
            const s = postStatus(p);
            return (
              <li key={p.id}>
                <Card className="!p-4">
                  <div className="flex gap-4">
                    <div className="hidden size-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-canvas sm:flex">
                      {p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- picture served by our API
                        <img src={mediaUrl(p.image_url)} alt="" className="size-full object-cover" />
                      ) : (
                        <ImageOff className="size-6 text-muted" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={s.tone} dot>
                          {s.label}
                        </Badge>
                        {p.sample && <Badge tone="info">Sample</Badge>}
                        <span className="text-caption text-muted">{KIND_LABEL[p.kind]}</span>
                      </div>
                      <p className="font-display text-label font-bold leading-snug">{p.title.en}</p>
                      {p.title.te && <p className="text-body text-muted">{p.title.te}</p>}
                      <p className="line-clamp-2 text-body text-muted">{p.summary.en}</p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5" aria-hidden />
                          {p.districts.length ? p.districts.map((d) => d.name).join(", ") : "Every district"}
                        </span>
                        {p.kind === "story" && p.farmer_name && (
                          <span>
                            {p.farmer_name}, {p.farmer_place}
                          </span>
                        )}
                        {p.kind === "news" && p.source_name && <span>Source: {p.source_name}</span>}
                        {p.expires_on && <span>Until {fmtDate(p.expires_on)}</span>}
                        <span>
                          {p.published_at ? `Published ${fmtDate(p.published_at)}` : `Written ${fmtDate(p.created_at)}`}
                          {p.created_by ? ` by ${p.created_by}` : ""}
                        </span>
                        {!p.title.te && <span className="text-warning">No Telugu yet</span>}
                      </p>
                      {p.status === "rejected" && p.review_note && (
                        <p className="text-caption text-danger">
                          Sent back{p.reviewed_by ? ` by ${p.reviewed_by}` : ""}: {p.review_note}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line pt-3">
                    {p.status === "in_review" && canApprove && (
                      <>
                        <Button variant="secondary" className="h-9 text-caption" onClick={() => setRejecting(p)}>
                          <X className="size-4" aria-hidden /> Send back
                        </Button>
                        <Button className="h-9 text-caption" loading={busy === p.id + "approve"} onClick={() => act(p, "approve")}>
                          <Check className="size-4" aria-hidden /> Approve and publish
                        </Button>
                      </>
                    )}
                    {p.live && (
                      <Button variant="secondary" className="h-9 text-caption" loading={busy === p.id + "archive"} onClick={() => act(p, "archive")}>
                        <EyeOff className="size-4" aria-hidden /> Take down
                      </Button>
                    )}
                    {!p.live && (
                      <Button variant="ghost" className="h-9 text-caption" loading={busy === p.id + "delete"} onClick={() => act(p, "delete")}>
                        <Trash2 className="size-4" aria-hidden /> Delete
                      </Button>
                    )}
                    <Button variant="secondary" className="h-9 text-caption" onClick={() => setEditing(p)} disabled={!options}>
                      <Pencil className="size-4" aria-hidden /> Edit
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Write a post" : `Edit ${editing ? KIND_LABEL[editing.kind].toLowerCase() : ""}`}
        wide
      >
        {editing !== null && options && (
          <PostEditor
            key={editing === "new" ? `new-${kind}` : editing.id}
            initial={editing === "new" ? emptyInput(kind) : inputOf(editing)}
            postId={editing === "new" ? undefined : editing.id}
            imageUrl={editing === "new" ? null : editing.image_url}
            options={options}
            onCancel={() => setEditing(null)}
            onSaved={(p) => {
              replace(p);
              setKind(p.kind);
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)} title="Send back for changes">
        <div className="space-y-4">
          <TextAreaField
            label="What needs changing"
            hint="The writer sees this on the post."
            required
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy === "reject"} disabled={reason.trim().length < 3} onClick={reject}>
              Send back
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
