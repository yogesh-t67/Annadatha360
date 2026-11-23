import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { type PassportLang, PassportView } from "@/components/passport-view";
import { PrintButton } from "@/components/print-button";
import { Logo } from "@/components/ui";
import type { Passport } from "@/lib/passport";
import { API_URL } from "@/lib/server/backend";

/**
 * A Crop Passport the farmer chose to share (link or QR code). No login: anyone with the link may see it.
 * The link stops working when the farmer stops sharing; then this shows the not-found page.
 */

export const metadata: Metadata = { title: "Crop Passport" };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const TEXT = {
  en: {
    title: "Crop Passport",
    honest: "The farmer's own records of this crop, checked by Annadata 360 against government pesticide rules.",
    print: "Print",
    other: "తెలుగు",
  },
  te: {
    title: "పంట పాస్‌పోర్ట్",
    honest: "ఈ పంటపై రైతు స్వయంగా నమోదు చేసిన వివరాలు, ప్రభుత్వ పురుగుమందుల నియమాలతో అన్నదాత 360 తనిఖీ చేసింది.",
    print: "ప్రింట్",
    other: "English",
  },
};

async function load(token: string, lang: PassportLang): Promise<Passport | null> {
  if (!/^[\w-]{16,64}$/.test(token)) return null;
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const res = await fetch(`${API_URL}/passport/${encodeURIComponent(token)}?lang=${lang}`, {
    cache: "no-store",
    headers: ip ? { "X-Real-IP": ip } : {},
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Passport: backend answered ${res.status}`);
  return res.json();
}

export default async function PublicPassportPage({ params, searchParams }: Props) {
  const { token } = await params;
  const lang: PassportLang = (await searchParams).lang === "te" ? "te" : "en";
  const passport = await load(token, lang);
  if (!passport) notFound();
  const t = TEXT[lang];

  return (
    <div lang={lang} className="flex-1 bg-canvas print:bg-white">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Logo caption={t.title} />
          <div className="flex items-center gap-2">
            <Link
              href={`/passport/${token}?lang=${lang === "te" ? "en" : "te"}`}
              className="inline-flex h-9 items-center rounded-sm border border-line bg-surface px-3 text-caption font-medium hover:bg-canvas print:hidden"
            >
              {t.other}
            </Link>
            <PrintButton label={t.print} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5 md:py-8">
        <p className="mb-4 flex items-start gap-2 rounded-md border border-tint-leaf-border bg-tint-leaf-bg px-4 py-3 text-caption text-brand-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t.honest}
        </p>
        <PassportView passport={passport} lang={lang} />
      </main>
    </div>
  );
}
