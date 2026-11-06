"use client";

import clsx from "clsx";
import { Check, Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

import { FieldLabel } from "@/components/ui";

import { passwordStrength } from "@/lib/password";

const LEVELS = {
  weak: { label: "Weak (not allowed)", bars: 1, cls: "bg-danger", text: "text-danger" },
  medium: { label: "Medium", bars: 2, cls: "bg-warning", text: "text-warning" },
  strong: { label: "Strong", bars: 3, cls: "bg-success", text: "text-success" },
};

/** Live strength meter under a new-password field. */
export function PasswordMeter({ password, email, compact = false }: { password: string; email?: string; compact?: boolean }) {
  const { strength, missing } = passwordStrength(password, email);
  if (compact) {
    // One line: the bars and the verdict side by side (sign-up form, where height matters).
    const level = strength === "empty" ? null : LEVELS[strength];
    return (
      <div aria-live="polite">
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1" aria-hidden>
            {[1, 2, 3].map((i) => (
              <span key={i} className={clsx("h-1 flex-1 rounded-full transition-colors", level && i <= level.bars ? level.cls : "bg-line")} />
            ))}
          </div>
          <span className={clsx("shrink-0 text-micro font-medium", level ? level.text : "text-muted")}>{level ? level.label : "8+ characters"}</span>
        </div>
        {missing.length > 0 && <p className="mt-1 text-micro text-muted">Needs: {missing.join("; ")}.</p>}
      </div>
    );
  }
  if (strength === "empty") {
    return <p className="text-sm text-muted">At least 8 characters. A short phrase you can remember works well.</p>;
  }
  const level = LEVELS[strength];
  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={clsx("h-1.5 flex-1 rounded-full", i <= level.bars ? level.cls : "bg-line")} />
        ))}
      </div>
      <p className={clsx("text-sm font-medium", level.text)}>{level.label}</p>
      {missing.length > 0 && <p className="text-sm text-muted">Needs: {missing.join("; ")}.</p>}
    </div>
  );
}

export function isAllowed(password: string, email?: string) {
  const { strength } = passwordStrength(password, email);
  return strength === "medium" || strength === "strong";
}

/** A password input with a show / hide eye (instead of typing it twice), plus the strength meter for new ones. */
export function PasswordField({
  label,
  value,
  onChange,
  email,
  isNew = false,
  confirmFor,
  hideMeter = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  email?: string;
  isNew?: boolean;
  /** Set on the "confirm password" box: the password it must match. */
  confirmFor?: string;
  /** The page shows the strength meter somewhere else (e.g. under both password boxes). */
  hideMeter?: boolean;
  error?: string;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-1.5">
      <FieldLabel htmlFor={id} required>
        {label}
      </FieldLabel>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={isNew || confirmFor !== undefined ? "new-password" : "current-password"}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={clsx(
            "block h-10 w-full rounded-sm border bg-surface pl-3 pr-11 text-sm text-ink",
            error ? "border-danger" : "border-line focus:border-brand-600",
          )}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-sm text-muted hover:text-ink"
        >
          {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </button>
      </div>
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : isNew && !hideMeter ? (
        <PasswordMeter password={value} email={email} />
      ) : confirmFor !== undefined && value ? (
        value === confirmFor ? (
          <p className="flex items-center gap-1 text-micro font-medium text-success">
            <Check className="size-3.5" aria-hidden /> Passwords match
          </p>
        ) : (
          <p className="text-micro text-danger">Doesn&apos;t match yet</p>
        )
      ) : null}
    </div>
  );
}
