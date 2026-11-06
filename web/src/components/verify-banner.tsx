"use client";

import { MailCheck } from "lucide-react";
import { useState } from "react";

import { api, ApiError } from "@/lib/api";

/** Top of the vendor portal until the email is verified: where the link went, and a way to get a new one. */
export function VerifyBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function resend() {
    setState("sending");
    setError("");
    try {
      await api("/auth/verify-email/resend", { method: "POST" });
      setState("sent");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
      setState("idle");
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-tint-sun-border bg-warning-bg px-4 py-3" role="status">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-warning shadow-sm">
        <MailCheck className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-64 text-sm">
        <p className="font-semibold text-ink">Verify your email</p>
        <p className="text-muted">
          {state === "sent" ? "New link sent to " : "We sent a link to "}
          <strong className="text-ink">{email}</strong>. Open it to confirm your email. You need this before you can submit your application.
        </p>
        {error && <p className="mt-1 text-danger">{error}</p>}
      </div>
      <button
        type="button"
        onClick={resend}
        disabled={state !== "idle"}
        className="h-9 shrink-0 rounded-sm border border-tint-sun-border bg-surface px-3.5 text-sm font-semibold text-warning transition hover:border-warning disabled:opacity-60"
      >
        {state === "sending" ? "Sending…" : state === "sent" ? "Sent ✓" : "Send a new link"}
      </button>
    </div>
  );
}
