"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Field rows: curved furrow lines drawn over the farm photo on the sign-in pages, like ploughed land seen from above.
 * Drawn from a formula (not a picture), so it stays sharp at any size and weighs nothing.
 */
export function FieldRows({ className }: { className?: string }) {
  const rows = Array.from({ length: 22 }, (_, i) => {
    const y = 330 + i * 26;
    const bend = 120 + i * 9;
    return `M -40 ${y} C 300 ${y - bend}, 700 ${y - bend * 0.35}, 1240 ${y - bend * 1.15}`;
  });
  return (
    <svg viewBox="0 0 1200 900" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden>
      <defs>
        <linearGradient id="rows-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.55" stopColor="white" stopOpacity="0.16" />
          <stop offset="1" stopColor="white" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      {rows.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="url(#rows-fade)" strokeWidth={i % 4 === 0 ? 1.6 : 0.8} />
      ))}
    </svg>
  );
}

/** Top right of the sign-in pages: the way to the other door (log in ↔ create an account). */
export function AuthSwitch() {
  const path = usePathname();
  const onRegister = path.startsWith("/register");
  if (!onRegister && path !== "/login") return null;
  return (
    <p className="flex items-center gap-3 text-sm text-white/75">
      <span className="hidden sm:inline">{onRegister ? "Already have an account?" : "New to Annadata 360?"}</span>
      <Link
        href={onRegister ? "/login" : "/register"}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/12 px-4 font-semibold text-white ring-1 ring-white/25 backdrop-blur transition hover:bg-white/20"
      >
        {onRegister ? "Log in" : "Create account"}
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </p>
  );
}
