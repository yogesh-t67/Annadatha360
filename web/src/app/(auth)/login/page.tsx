"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";

import { GOOGLE_PENDING_KEY, GoogleButton, OrDivider, useGoogleEnabled } from "@/components/google-button";
import { usePublicConfig } from "@/components/turnstile";
import { Alert, Button, Card, Field } from "@/components/ui";
import { ApiError, auth } from "@/lib/api";
import { safeNext } from "@/lib/next-path";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const [email, setEmail] = useState(params.get("email") ?? ""); // filled in after setting a password
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const portal = usePublicConfig()?.portal;
  const staffSite = portal === "admin"; // the separate admin website: staff only, no sign-up
  const googleOn = useGoogleEnabled() && !staffSite;

  async function google(credential: string) {
    setError("");
    setLoading(true);
    try {
      const out = await auth<{ stage: "mfa" | "done" | "register"; email?: string; full_name?: string }>("/google", { credential });
      if (out.stage === "done") {
        window.location.assign(safeNext(next));
        return;
      }
      if (out.stage === "mfa") {
        router.push(`/login/code${next ? `?next=${encodeURIComponent(next)}` : ""}`);
        return;
      }
      // Someone new: finish signing up with their business details.
      try {
        sessionStorage.setItem(GOOGLE_PENDING_KEY, JSON.stringify({ credential, email: out.email, full_name: out.full_name }));
      } catch {}
      router.push("/register");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection.");
      setLoading(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { stage } = await auth<{ stage: "mfa" | "mfa_setup" | "done" }>("/login", { email, password });
      if (stage === "done") {
        window.location.assign(safeNext(next)); // full load, so the app starts fresh with the new login
        return;
      }
      const q = next ? `?next=${encodeURIComponent(next)}` : "";
      router.push(stage === "mfa" ? `/login/code${q}` : `/login/setup${q}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection.");
      setLoading(false);
    }
  }

  return (
    <Card>
      <div className="auth-in">
      <h1>{staffSite ? "Staff login" : "Welcome back"}</h1>
      <p className="mt-1 text-sm text-muted">
        {staffSite
          ? "For the Annadata team. Log in with your work email."
          : portal === "vendor"
            ? "Log in to your vendor portal."
            : "Log in to your vendor portal. AgriMart staff use email and password."}
      </p>
      {googleOn && (
        <div className="mt-6 space-y-5">
          <GoogleButton onCredential={google} />
          <OrDivider />
        </div>
      )}
      <form onSubmit={submit} className={googleOn ? "mt-5 space-y-4" : "mt-6 space-y-4"} noValidate>
        {params.get("expired") && !error && <Alert kind="info">Your session ended. Please log in again.</Alert>}
        {params.get("reset") && !error && <Alert kind="success">Password changed. Log in with the new one.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" loading={loading} disabled={!email || !password} className="w-full">
          Continue
        </Button>
      </form>
      <div className="mt-5 flex items-center justify-between text-sm">
        <Link href="/forgot-password" className="text-brand-700 hover:underline">
          Forgot password?
        </Link>
        {!staffSite && (
          <Link href="/register" className="font-semibold text-brand-700 hover:underline">
            New vendor? Create an account
          </Link>
        )}
      </div>
      </div>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
