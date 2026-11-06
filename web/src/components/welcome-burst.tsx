"use client";

import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import type React from "react";
import { useEffect } from "react";

const CONFETTI = ["bg-brand-600", "bg-accent", "bg-amber500", "bg-green400", "bg-blue500", "bg-green600"];
const STEPS = ["Account created", "Verification link sent to your email", "Setting up your vendor portal"];

/**
 * "You're in": a ripple, confetti and a drawn tick, then the steps tick off and the portal opens by itself.
 * Uses the pay-* animations in globals.css (they switch off for people who ask for less motion).
 */
export function WelcomeBurst({ name, onDone, delayMs = 3400 }: { name: string; onDone: () => void; delayMs?: number }) {
  useEffect(() => {
    const t = setTimeout(onDone, delayMs);
    return () => clearTimeout(t);
  }, [onDone, delayMs]);

  return (
    <div className="flex flex-col items-center py-4 text-center" role="status" aria-live="polite">
      <div className="relative flex size-28 items-center justify-center">
        <span className="pay-ripple absolute inset-0 rounded-full bg-green100" />
        <span className="pay-ripple absolute inset-0 rounded-full bg-accent/25" style={{ animationDelay: "0.8s" }} />
        {Array.from({ length: 22 }, (_, i) => {
          const angle = (i / 22) * Math.PI * 2;
          const dist = 78 + (i % 3) * 20;
          return (
            <span
              key={i}
              aria-hidden
              className={clsx("pay-burst absolute left-1/2 top-1/2 rounded-sm", i % 4 === 0 ? "size-2 rounded-full" : "h-2.5 w-1.5", CONFETTI[i % CONFETTI.length])}
              style={
                {
                  "--x": `${Math.cos(angle) * dist}px`,
                  "--y": `${Math.sin(angle) * dist}px`,
                  "--r": `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
                } as React.CSSProperties
              }
            />
          );
        })}
        <svg viewBox="0 0 56 56" className="pay-pop relative size-28" aria-hidden>
          <circle cx="28" cy="28" r="26" className="fill-green600" />
          <circle cx="28" cy="28" r="26" fill="none" strokeWidth="3" className="pay-circle stroke-green700" />
          <path d="M16 29 l8 8 l16 -17" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="pay-tick" />
        </svg>
      </div>

      <h1 className="pay-rise mt-6" style={{ animationDelay: "0.75s" }}>
        Welcome, {name.split(" ")[0]}!
      </h1>
      <p className="pay-rise mt-1.5 max-w-sm text-sm text-muted" style={{ animationDelay: "0.9s" }}>
        Your vendor account is ready. Next, tell us about your business so Annadata can approve you.
      </p>

      <ul className="mt-6 w-full max-w-xs space-y-2.5 text-left text-sm">
        {STEPS.map((s, i) => (
          <li key={s} className="pay-rise flex items-center gap-2.5" style={{ animationDelay: `${1.1 + i * 0.45}s` }}>
            <span className="flex size-5 items-center justify-center rounded-full bg-brand-600 text-white">
              <svg viewBox="0 0 16 16" className="size-3" aria-hidden>
                <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            {s}
          </li>
        ))}
      </ul>

      <div className="mt-6 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-brand-50" aria-hidden>
        <div className="welcome-fill h-full rounded-full bg-brand-600" style={{ animationDuration: `${delayMs}ms` }} />
      </div>
      <button type="button" onClick={onDone} className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
        Start setting up <ArrowRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}
