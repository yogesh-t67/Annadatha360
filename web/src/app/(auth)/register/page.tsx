"use client";

import clsx from "clsx";
import { Building2, Tractor } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useState, useSyncExternalStore } from "react";

import { GOOGLE_PENDING_KEY, GoogleButton, OrDivider, useGoogleEnabled } from "@/components/google-button";
import { isAllowed, PasswordField, PasswordMeter } from "@/components/password-meter";
import { Turnstile, useTurnstileSiteKey } from "@/components/turnstile";
import { Alert, Button, Card, Field } from "@/components/ui";
import { WelcomeBurst } from "@/components/welcome-burst";
import { ApiError, auth } from "@/lib/api";

const KINDS = [
  { value: "business", title: "Business", text: "Shop, dealer or company", id: "GSTIN", icon: Building2 },
  { value: "individual", title: "Individual", text: "Tractor or labour team", id: "PAN", icon: Tractor },
] as const;

type Kind = (typeof KINDS)[number]["value"];
type Stage = "done" | "mfa" | "mfa_setup" | "register";
/** A Google sign-in for someone new, kept while they add their business details (also handed over from Login). */
type GooglePending = { credential: string; email: string; full_name: string };


const noop = () => () => {};
/** Read once in the browser; the server always renders the plain form. */
function useHandedOverGoogle(): GooglePending | null {
  const raw = useSyncExternalStore(
    noop,
    () => {
      try {
        return sessionStorage.getItem(GOOGLE_PENDING_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  try {
    return raw ? (JSON.parse(raw) as GooglePending) : null;
  } catch {
    return null;
  }
}

function KindPicker({ value, onChange }: { value: Kind; onChange: (k: Kind) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">You are a</legend>
      <div className="grid grid-cols-2 gap-2.5">
        {KINDS.map((k) => {
          const on = value === k.value;
          return (
            <label
              key={k.value}
              className={clsx(
                "relative flex cursor-pointer items-center gap-2.5 rounded-sm border px-3 py-2.5 transition",
                on ? "border-brand-600 bg-brand-50 shadow-sm" : "border-line hover:border-brand-600/60",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600",
              )}
            >
              <input type="radio" name="kind" value={k.value} checked={on} onChange={() => onChange(k.value)} className="sr-only" />
              <span className={clsx("hidden size-8 shrink-0 items-center justify-center rounded-sm sm:flex", on ? "bg-brand-600 text-white" : "bg-canvas text-muted")}>
                <k.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="flex items-baseline gap-1.5 text-sm font-semibold">
                  {k.title}
                  <span className="text-micro font-semibold tracking-wide text-muted">{k.id}</span>
                </span>
                <span className="block truncate text-micro text-muted">{k.text}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", full_name: "", phone: "", trade_name: "", kind: "business" as Kind, password: "" });
  const [confirm, setConfirm] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [resetCaptcha, setResetCaptcha] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [welcome, setWelcome] = useState<{ name: string; stage: Stage } | null>(null);
  const handedOver = useHandedOverGoogle();
  const [fromButton, setFromButton] = useState<GooglePending | null>(null);
  const [googleCancelled, setGoogleCancelled] = useState(false);
  const pending = googleCancelled ? null : (fromButton ?? handedOver);
  const onToken = useCallback((t: string | null) => setCaptcha(t), []);
  const siteKey = useTurnstileSiteKey();
  const googleOn = useGoogleEnabled();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const finish = useCallback(() => {
    try {
      sessionStorage.removeItem(GOOGLE_PENDING_KEY);
    } catch {}
    if (welcome?.stage === "mfa_setup") router.push("/login/setup?next=/vendor");
    else if (welcome?.stage === "mfa") router.push("/login/code?next=/vendor");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load, so the portal starts fresh with the new login
    else window.location.assign("/vendor");
  }, [router, welcome?.stage]);

  function fail(err: unknown) {
    if (err instanceof ApiError) {
      setErrors(err.fields);
      setError(err.code === "validation_error" ? "Some details need fixing." : err.message);
    } else setError("Couldn't reach the server. Check your connection.");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setErrors({});
    setLoading(true);
    try {
      const { stage } = await auth<{ stage: Stage }>("/register", { ...form, captcha_token: captcha });
      setWelcome({ name: form.full_name, stage });
    } catch (err) {
      fail(err);
      setResetCaptcha((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  async function google(credential: string) {
    setError("");
    setLoading(true);
    try {
      const out = await auth<{ stage: Stage; email?: string; full_name?: string }>("/google", { credential });
      if (out.stage === "register") {
        setGoogleCancelled(false);
        setFromButton({ credential, email: out.email ?? "", full_name: out.full_name ?? "" });
      } else {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- already has an account: a full load logs them in
        window.location.assign("/vendor");
      }
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  }

  async function submitGoogle(e: FormEvent) {
    e.preventDefault();
    if (!pending) return;
    setError("");
    setErrors({});
    setLoading(true);
    try {
      const { stage } = await auth<{ stage: Stage }>("/google", {
        credential: pending.credential,
        kind: form.kind,
        trade_name: form.trade_name,
        phone: form.phone,
      });
      if (stage === "register") throw new ApiError(422, "missing", "Fill in your business details");
      setWelcome({ name: pending.full_name, stage });
    } catch (err) {
      fail(err);
      if (err instanceof ApiError && err.code.startsWith("google")) setGoogleCancelled(true); // the Google sign-in expired
    } finally {
      setLoading(false);
    }
  }

  if (welcome) {
    return (
      <Card>
        <WelcomeBurst name={welcome.name} onDone={finish} />
      </Card>
    );
  }

  if (pending) {
    return (
      <Card>
        <div className="auth-in">
          <p className="text-sm font-medium text-brand-700">Signed in with Google</p>
          <h1 className="mt-1">Almost there, {pending.full_name.split(" ")[0]}</h1>
          <p className="mt-1.5 text-sm text-muted">
            Tell us about your business. You&apos;ll log in with <strong className="text-ink">{pending.email}</strong>.
          </p>
          <form onSubmit={submitGoogle} className="mt-6 space-y-4" noValidate>
            {error && <Alert kind="error">{error}</Alert>}
            <KindPicker value={form.kind} onChange={(kind) => setForm({ ...form, kind })} />
            <Field
              label={form.kind === "business" ? "Shop or business name" : "Name farmers will see"}
              required
              placeholder={form.kind === "business" ? "e.g. Sri Lakshmi Agro Agencies" : "e.g. Ravi Tractor Services"}
              value={form.trade_name}
              onChange={set("trade_name")}
              error={errors.trade_name}
            />
            <Field label="Mobile number" required type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={form.phone} onChange={set("phone")} error={errors.phone} />
            <Button type="submit" loading={loading} disabled={!form.trade_name || !form.phone} className="h-11 w-full">
              Create vendor account
            </Button>
          </form>
          <button
            type="button"
            onClick={() => {
              setGoogleCancelled(true);
              setFromButton(null);
              try {
                sessionStorage.removeItem(GOOGLE_PENDING_KEY);
              } catch {}
            }}
            className="mt-4 w-full text-center text-sm text-muted hover:text-ink"
          >
            Use a different way to sign up
          </button>
        </div>
      </Card>
    );
  }

  const ready =
    form.email && form.full_name && form.phone && form.trade_name && isAllowed(form.password, form.email) && confirm === form.password && siteKey !== undefined && (!siteKey || captcha);

  return (
    <Card>
      <div className="auth-in">
        <h1>Create your vendor account</h1>
        <p className="mt-1 text-sm text-muted">Free to join. Start selling once Annadata approves you.</p>

        {googleOn && (
          <div className="mt-5 space-y-4">
            <GoogleButton text="signup_with" onCredential={google} />
            <OrDivider />
          </div>
        )}

        <form onSubmit={submit} className={clsx("space-y-3.5", googleOn ? "mt-4" : "mt-5")} noValidate>
          {error && <Alert kind="error">{error}</Alert>}
          <KindPicker value={form.kind} onChange={(kind) => setForm({ ...form, kind })} />
          <Field
            label={form.kind === "business" ? "Shop or business name" : "Name farmers will see"}
            required
            placeholder={form.kind === "business" ? "e.g. Sri Lakshmi Agro Agencies" : "e.g. Ravi Tractor Services"}
            value={form.trade_name}
            onChange={set("trade_name")}
            error={errors.trade_name}
          />
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Your full name" required autoComplete="name" value={form.full_name} onChange={set("full_name")} error={errors.full_name} />
            <Field label="Mobile number" required type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={form.phone} onChange={set("phone")} error={errors.phone} />
          </div>
          <Field label="Email" required type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set("email")} error={errors.email} />
          <div className="space-y-2">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <PasswordField
                label="Password"
                isNew
                hideMeter
                value={form.password}
                onChange={(password) => setForm({ ...form, password })}
                email={form.email}
                error={errors.password}
              />
              <PasswordField label="Confirm password" confirmFor={form.password} value={confirm} onChange={setConfirm} />
            </div>
            <PasswordMeter compact password={form.password} email={form.email} />
          </div>
          {siteKey && <Turnstile siteKey={siteKey} onToken={onToken} resetKey={resetCaptcha} />}
          <Button type="submit" loading={loading} disabled={!ready} className="!mt-5 h-11 w-full">
            Create vendor account
          </Button>
          {error && errors.email && (
            <p className="text-center text-sm">
              <Link href={`/login?email=${encodeURIComponent(form.email)}`} className="font-semibold text-brand-700 hover:underline">
                Log in with this email instead
              </Link>
            </p>
          )}
        </form>
      </div>
    </Card>
  );
}
