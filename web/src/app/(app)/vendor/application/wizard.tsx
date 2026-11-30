"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Alert, Card } from "@/components/ui";
import { stepOf, type Vendor, type VendorOptions } from "@/lib/vendor";

import { AreasStep, BankStep, BusinessStep, LicencesStep, OfferingsStep, SubmitStep } from "./steps";

const STEPS = [
  { key: "business", label: "Business details", hint: "Name, GSTIN, PAN, address" },
  { key: "offerings", label: "What you offer", hint: "Products, rentals, services" },
  { key: "areas", label: "Districts", hint: "Where farmers find you" },
  { key: "bank", label: "Bank account", hint: "Where you get paid" },
  { key: "licences", label: "Licences", hint: "Needed for some products" },
  { key: "submit", label: "Review and submit", hint: "Send to AgriMart" },
] as const;

/** Filling in the application: one step at a time, with the steps and what's still missing alongside. */
export function Wizard({ vendor, options, onSaved }: { vendor: Vendor; options: VendorOptions; onSaved: (v: Vendor) => void }) {
  const openSteps = new Set(vendor.missing.map((m) => stepOf(m.code)));
  const requested = useSearchParams().get("step");
  const [step, setStep] = useState<string>(() =>
    STEPS.some((s) => s.key === requested) ? requested! : (STEPS.find((s) => openSteps.has(s.key))?.key ?? "business"),
  );
  const index = STEPS.findIndex((s) => s.key === step);
  const sections = STEPS.length - 1;
  const doneCount = STEPS.filter((s) => s.key !== "submit" && !openSteps.has(s.key)).length;

  const go = (key: string) => {
    setStep(key);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const props = {
    vendor,
    options,
    onSaved,
    locked: false,
    onNext: index < STEPS.length - 1 ? () => go(STEPS[index + 1].key) : undefined,
    onBack: index > 0 ? () => go(STEPS[index - 1].key) : undefined,
  };

  return (
    <div className="space-y-5">
      {vendor.status === "rejected" && vendor.rejection_reason && (
        <Alert kind="warning">
          <p className="font-medium">AgriMart asked for changes:</p>
          <p className="mt-1 whitespace-pre-line">{vendor.rejection_reason}</p>
          <p className="mt-2">Fix these and submit again.</p>
        </Alert>
      )}

      {/* Progress */}
      <div className="min-w-0 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">
            Step {index + 1} of {STEPS.length}
            <span className="font-normal text-muted"> · {STEPS[index].label}</span>
          </p>
          <p className="text-sm text-muted">
            {doneCount} of {sections} sections complete
          </p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuemin={0} aria-valuemax={sections} aria-valuenow={doneCount}>
          <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${(doneCount / sections) * 100}%` }} />
        </div>
        {/* Phone and tablet: the steps as a row */}
        <ol className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden">
          {STEPS.map((s, i) => (
            <li key={s.key} className="shrink-0">
              <button
                type="button"
                onClick={() => go(s.key)}
                aria-current={s.key === step ? "step" : undefined}
                className={clsx(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-micro font-medium",
                  s.key === step ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line text-muted",
                )}
              >
                <StepMark n={i + 1} done={s.key !== "submit" && !openSteps.has(s.key)} small />
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        {/* Desktop: the steps down the side */}
        <nav aria-label="Application steps" className="sticky top-6 hidden lg:block">
          <ol className="space-y-1">
            {STEPS.map((s, i) => {
              const done = s.key !== "submit" && !openSteps.has(s.key);
              const current = s.key === step;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => go(s.key)}
                    aria-current={current ? "step" : undefined}
                    className={clsx(
                      "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition",
                      current ? "bg-surface shadow-sm ring-1 ring-line" : "hover:bg-surface/70",
                    )}
                  >
                    <StepMark n={i + 1} done={done} current={current} />
                    <span className="min-w-0">
                      <span className={clsx("block text-sm", current ? "font-semibold text-ink" : "font-medium text-ink/80")}>{s.label}</span>
                      <span className={clsx("block text-micro", !done && s.key !== "submit" && !current ? "text-warning" : "text-muted")}>
                        {!done && s.key !== "submit" && !current ? "Needs details" : s.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <Card className="min-w-0 p-5 sm:p-7">
          {step === "business" && <BusinessStep {...props} />}
          {step === "offerings" && <OfferingsStep {...props} />}
          {step === "areas" && <AreasStep {...props} />}
          {step === "bank" && <BankStep {...props} />}
          {step === "licences" && <LicencesStep {...props} />}
          {step === "submit" && <SubmitStep {...props} goTo={(_, code) => go(stepOf(code))} />}
        </Card>
      </div>
    </div>
  );
}

function StepMark({ n, done, current, small }: { n: number; done: boolean; current?: boolean; small?: boolean }) {
  return (
    <span
      className={clsx(
        "flex shrink-0 items-center justify-center rounded-full font-semibold",
        small ? "size-5 text-micro" : "mt-0.5 size-7 text-micro",
        done ? "bg-success text-white" : current ? "bg-brand-600 text-white" : "border border-line bg-surface text-muted",
      )}
      aria-label={done ? "done" : undefined}
    >
      {done ? <Check className={small ? "size-2.5" : "size-3.5"} strokeWidth={3} /> : n}
    </span>
  );
}
