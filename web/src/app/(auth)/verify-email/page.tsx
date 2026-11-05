"use client";

import { ArrowRight, MailWarning } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { Card, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

type State = { kind: "checking" } | { kind: "done"; email: string } | { kind: "failed"; message: string };

/** The page the "Verify your email" link opens. The link works once, so it is sent only once (not again on re-render). */
function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const sent = useRef(false);
  const [state, setState] = useState<State>(
    token ? { kind: "checking" } : { kind: "failed", message: "This link is incomplete. Open it again from the email." },
  );

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api<{ email: string }>("/auth/verify-email", { body: { token }, authRetry: false })
      .then((r) => setState({ kind: "done", email: r.email }))
      .catch((err) =>
        setState({ kind: "failed", message: err instanceof ApiError ? err.message : "Couldn't reach the server. Try again." }),
      );
  }, [token]);

  if (state.kind === "checking") {
    return (
      <Card>
        <div className="flex justify-center py-10">
          <Spinner label="Checking your link" />
        </div>
      </Card>
    );
  }

  if (state.kind === "failed") {
    return (
      <Card className="text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-warning-bg">
          <MailWarning className="size-7 text-warning" aria-hidden />
        </span>
        <h1 className="mt-4">This link didn&apos;t work</h1>
        <p className="mt-2 text-sm text-muted">{state.message}</p>
        <p className="mt-1 text-sm text-muted">Log in and use “Send a new link” at the top of your portal.</p>
        <Link href="/login" className="mt-6 inline-flex h-11 items-center gap-2 rounded-sm bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700">
          Log in <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Card>
    );
  }

  return (
    <Card className="text-center">
      <div className="relative mx-auto flex size-24 items-center justify-center">
        <span className="pay-ripple absolute inset-0 rounded-full bg-green100" />
        <svg viewBox="0 0 56 56" className="pay-pop relative size-24" aria-hidden>
          <circle cx="28" cy="28" r="26" className="fill-green600" />
          <circle cx="28" cy="28" r="26" fill="none" strokeWidth="3" className="pay-circle stroke-green700" />
          <path d="M16 29 l8 8 l16 -17" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="pay-tick" />
        </svg>
      </div>
      <h1 className="pay-rise mt-5" style={{ animationDelay: "0.7s" }}>
        Email verified
      </h1>
      <p className="pay-rise mt-2 text-sm text-muted" style={{ animationDelay: "0.85s" }}>
        <strong className="text-ink">{state.email}</strong> is confirmed. You can submit your application once it&apos;s complete.
      </p>
      <Link
        href="/vendor"
        className="pay-rise mt-6 inline-flex h-11 items-center gap-2 rounded-sm bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700"
        style={{ animationDelay: "1s" }}
      >
        Go to your portal <ArrowRight className="size-4" aria-hidden />
      </Link>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
