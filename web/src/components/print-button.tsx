"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-line bg-surface px-3 text-caption font-medium hover:bg-canvas print:hidden"
    >
      <Printer className="size-4" aria-hidden /> {label}
    </button>
  );
}
