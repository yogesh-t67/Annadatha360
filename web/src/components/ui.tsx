"use client";

import clsx from "clsx";
import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type React from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { createContext, forwardRef, useContext, useId, useState } from "react";

/** Small set of building blocks used by every ERP screen. */

/**
 * The Annadata 360 logo. With the name: the emblem (brand/mark.png, the logo's artwork without its built-in
 * lettering, so the name isn't shown twice) next to "Annadata 360" in the heading font. Without the name: the full
 * logo (brand/logo.jpg, the same image as the farmer app, copied in by design/build-tokens.mjs).
 */
export function Logo({
  size = "md",
  showName = true,
  onDark = false,
  caption,
}: {
  size?: "md" | "lg";
  showName?: boolean;
  onDark?: boolean;
  /** A small line under the name, e.g. "Vendor portal". */
  caption?: string;
}) {
  if (!showName) {
    const px = size === "lg" ? 72 : 36;
    return <Image src="/brand/logo.jpg" alt="Annadata 360" width={px} height={px} priority className="rounded-full" />;
  }
  const px = size === "lg" ? (caption ? 48 : 64) : caption ? 40 : 34;
  return (
    <span className="inline-flex items-center gap-3">
      <Image
        src="/brand/mark.png"
        alt=""
        width={px}
        height={px}
        priority
        className={clsx("shrink-0 rounded-full", onDark ? "shadow-[0_2px_12px_rgb(0_0_0/0.3)] ring-2 ring-white/90" : "ring-1 ring-line")}
      />
      <span className="flex flex-col gap-1.5">
        <span
          className={clsx(
            "whitespace-nowrap font-display font-bold leading-none tracking-tight",
            caption ? (size === "lg" ? "text-[24px]" : "text-[20px]") : size === "lg" ? "text-display" : "text-h2",
            onDark ? "text-white" : "text-brand-800",
          )}
        >
          {/* On dark green the brand amber is too dark to read, so "360" uses the light amber there. */}
          Annadata <span className={onDark ? "text-amber300" : "text-accent"}>360</span>
        </span>
        {caption && (
          <span className={clsx("text-micro font-semibold uppercase leading-none tracking-[0.12em]", onDark ? "text-white/75" : "text-muted")}>
            {caption}
          </span>
        )}
      </span>
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  loading?: boolean;
};

export function Button({ variant = "primary", loading, disabled, className, children, ...rest }: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={clsx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-sm px-4 text-body font-medium transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-60",
        variant === "primary" && "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
        variant === "secondary" && "border border-line bg-surface text-ink hover:bg-canvas",
        variant === "danger" && "bg-danger text-white hover:opacity-90",
        variant === "ghost" && "text-muted hover:bg-canvas hover:text-ink",
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/**
 * Field label with the required / optional marker used on every ERP form:
 * required → red "*" after the label; optional → grey "(optional)".
 */
export function FieldLabel({
  htmlFor,
  id,
  children,
  required,
  optional,
}: {
  htmlFor?: string;
  id?: string;
  children: ReactNode;
  required?: boolean;
  optional?: boolean;
}) {
  const Tag = htmlFor ? "label" : "p";
  return (
    <Tag htmlFor={htmlFor} id={id} className="block text-body font-medium text-ink">
      {children}
      {required && (
        <span className="ml-0.5 text-danger" aria-hidden>
          *
        </span>
      )}
      {required && <span className="sr-only"> (required)</span>}
      {optional && !required && <span className="ml-1 font-normal text-muted">(optional)</span>}
    </Tag>
  );
}

/** "Fields marked * are required", shown at the top of forms that have required fields. */
export function RequiredNote() {
  return (
    <p className="text-caption text-muted">
      Fields marked <span className="text-danger">*</span> are required.
    </p>
  );
}

/** A required field left empty after the person has been in it. */
function useRequiredCheck(required: boolean | undefined, value: unknown) {
  const [touched, setTouched] = useState(false);
  const empty = value === undefined || value === null || String(value).trim() === "";
  return { missing: !!required && touched && empty, onBlur: () => setTouched(true) };
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
};

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, optional, className, id, onBlur, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const check = useRequiredCheck(rest.required && !rest.readOnly, rest.value);
  error = error ?? (check.missing ? "This field is required" : undefined);
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={clsx("space-y-1.5", className)}>
      <FieldLabel htmlFor={inputId} required={rest.required} optional={optional}>
        {label}
      </FieldLabel>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={clsx(
          "block h-11 w-full rounded-sm border bg-surface px-3 text-body text-ink placeholder:text-text-tertiary",
          error ? "border-danger" : "border-border-input focus:border-brand-600",
        )}
        onBlur={(e) => {
          check.onBlur();
          onBlur?.(e);
        }}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-error`} className="text-caption text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-caption text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

/** Inside the sign-in screens the form sits straight on the page, so cards there drop their border and padding. */
const CardChrome = createContext(true);

export function PlainCards({ children }: { children: ReactNode }) {
  return <CardChrome.Provider value={false}>{children}</CardChrome.Provider>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  const chrome = useContext(CardChrome);
  return (
    <div className={clsx(chrome && "rounded-md border border-line bg-surface p-6 shadow-sm", className)}>{children}</div>
  );
}

const ALERT = {
  error: { icon: AlertCircle, cls: "border-danger/30 bg-danger-bg text-danger" },
  warning: { icon: TriangleAlert, cls: "border-warning/30 bg-warning-bg text-warning" },
  success: { icon: CheckCircle2, cls: "border-success/30 bg-success-bg text-success" },
  info: { icon: Info, cls: "border-line bg-canvas text-ink" },
};

export function Alert({ kind = "info", children }: { kind?: keyof typeof ALERT; children: ReactNode }) {
  const { icon: Icon, cls } = ALERT[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={clsx("flex gap-2 rounded-sm border px-3 py-2.5 text-body", cls)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-caption text-muted" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}…
    </div>
  );
}

export function PageTitle({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <p className="mb-0.5 text-caption text-muted">{eyebrow}</p>}
        <h1 className="font-display text-h1 font-bold tracking-tight text-balance">{title}</h1>
        {subtitle && <div className="mt-0.5 text-caption text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const BUTTON_LOOK = {
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
  secondary: "border border-line bg-surface text-ink shadow-sm hover:border-brand-600 hover:text-brand-800",
} as const;

/** A link that looks like a button: "Add listing", "Promote a product". */
export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: keyof typeof BUTTON_LOOK;
  size?: "sm" | "md";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={clsx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm font-medium transition-colors",
        size === "md" ? "h-11 px-4 text-body" : "h-9 px-3 text-caption",
        BUTTON_LOOK[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** A white box with a heading and an optional link on the right, for dashboard sections. */
export function Panel({
  title,
  action,
  children,
  className,
  flush,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Content runs edge to edge (lists with their own dividers). */
  flush?: boolean;
}) {
  return (
    <section className={clsx("overflow-hidden rounded-md border border-line bg-surface shadow-sm", className)}>
      <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
        <h2 className="font-display text-h2 font-bold">{title}</h2>
        {action}
      </div>
      <div className={flush ? "pb-1" : "px-5 pb-5 pt-2"}>{children}</div>
    </section>
  );
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "brand" | "info";

const STAT_ICON: Record<Tone, string> = {
  neutral: "bg-tint-stone-bg text-ink",
  success: "bg-tint-leaf-bg text-brand-700",
  brand: "bg-tint-leaf-bg text-brand-700",
  warning: "bg-tint-sun-bg text-warning",
  danger: "bg-danger-bg text-danger",
  info: "bg-tint-sky-bg text-info",
};

/** One number with its label, used on every dashboard. Links to the page that explains it. */
export function StatCard({
  icon: Icon,
  label,
  value,
  note,
  tone = "brand",
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  href?: string;
}) {
  const body = (
    <div
      className={clsx(
        "flex h-full flex-col gap-3 rounded-md border border-line bg-surface p-3.5 shadow-sm transition sm:p-4",
        href && "group-hover:-translate-y-0.5 group-hover:border-brand-600 group-hover:shadow-md",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption font-medium text-muted">{label}</p>
        <span className={clsx("flex size-9 items-center justify-center rounded-sm", STAT_ICON[tone])}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
      </div>
      <div>
        <p className="font-display text-display font-bold leading-none tabular-nums">{value}</p>
        {note && <p className="mt-1.5 text-micro text-muted">{note}</p>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="group block h-full rounded-md">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Underlined tabs with a count each; the active one is chosen by the page (usually from the URL). */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { value: T; label: string; count?: number; alert?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={clsx(
              "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-body font-medium transition-colors",
              on ? "border-brand-600 text-brand-800" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={clsx(
                  "min-w-6 rounded-full px-1.5 py-px text-center text-micro font-semibold tabular-nums",
                  t.alert && t.count > 0 ? "bg-danger-bg text-danger" : on ? "bg-brand-50 text-brand-800" : "bg-gray100 text-muted",
                )}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** What a list says when it has nothing in it: what will appear here, and how to add the first one. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-md border border-dashed border-line bg-surface px-6 py-12 text-center">
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-brand-50">
        <Icon className="size-7 text-brand-700" aria-hidden />
      </span>
      <p className="font-display text-h2 font-bold">{title}</p>
      {children && <div className="mt-1 max-w-md text-body text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Grey placeholder in the shape of content that is still loading. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-sm bg-gray100", className)} aria-hidden />;
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  options: { value: string; label: string }[];
  placeholder?: string;
  optional?: boolean;
};

export function SelectField({ label, error, hint, options, placeholder, optional, className, id, onBlur, ...rest }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const check = useRequiredCheck(rest.required && !rest.disabled, rest.value);
  error = error ?? (check.missing ? "Please choose one" : undefined);
  return (
    <div className={clsx("space-y-1.5", className)}>
      <FieldLabel htmlFor={selectId} required={rest.required} optional={optional}>
        {label}
      </FieldLabel>
      <select
        id={selectId}
        onBlur={(e) => {
          check.onBlur();
          onBlur?.(e);
        }}
        aria-invalid={error ? true : undefined}
        className={clsx(
          "block h-11 w-full rounded-sm border bg-surface px-3 text-body",
          error ? "border-danger" : "border-border-input focus:border-brand-600",
        )}
        {...rest}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error ? <p className="text-caption text-danger">{error}</p> : hint ? <p className="text-caption text-muted">{hint}</p> : null}
    </div>
  );
}

export function Badge({ tone = "neutral", dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-micro font-semibold",
        tone === "neutral" && "bg-gray100 text-muted",
        tone === "success" && "bg-success-bg text-success",
        tone === "warning" && "bg-warning-bg text-warning",
        tone === "danger" && "bg-danger-bg text-danger",
        tone === "brand" && "bg-brand-50 text-brand-800",
        tone === "info" && "bg-info-bg text-info",
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
};

export function TextAreaField({ label, error, hint, optional, className, id, onBlur, ...rest }: TextAreaProps) {
  const autoId = useId();
  const areaId = id ?? autoId;
  const check = useRequiredCheck(rest.required && !rest.readOnly, rest.value);
  error = error ?? (check.missing ? "This field is required" : undefined);
  return (
    <div className={clsx("space-y-1.5", className)}>
      <FieldLabel htmlFor={areaId} required={rest.required} optional={optional}>
        {label}
      </FieldLabel>
      <textarea
        id={areaId}
        onBlur={(e) => {
          check.onBlur();
          onBlur?.(e);
        }}
        rows={4}
        aria-invalid={error ? true : undefined}
        className={clsx(
          "block w-full rounded-sm border bg-surface px-3 py-2 text-body placeholder:text-text-tertiary",
          error ? "border-danger" : "border-border-input focus:border-brand-600",
        )}
        {...rest}
      />
      {error ? <p className="text-caption text-danger">{error}</p> : hint ? <p className="text-caption text-muted">{hint}</p> : null}
    </div>
  );
}
