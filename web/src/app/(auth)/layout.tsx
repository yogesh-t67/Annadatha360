import { BadgeCheck, Languages, MapPinned } from "lucide-react";
import { headers } from "next/headers";
import Image from "next/image";
import type { ReactNode } from "react";

import { AuthSwitch, FieldRows } from "@/components/auth-art";
import { Logo, PlainCards } from "@/components/ui";
import { portalFor } from "@/lib/portal";

const STEPS = [
  { title: "Register", text: "Your shop and a password, in a minute" },
  { title: "Get approved", text: "Annadata checks your GSTIN, PAN and licences" },
  { title: "Start selling", text: "Farmers in your districts find you in the app" },
];

const TRUST = [
  { icon: MapPinned, text: "Every district of AP and Telangana" },
  { icon: Languages, text: "Telugu and English" },
  { icon: BadgeCheck, text: "Verified vendors only" },
];

/**
 * Sign-in screens (login, register, invite, password reset, codes).
 * The farm photo fills the whole page, tinted in the brand green with drawn field rows over it. The pitch sits on the
 * left and the form floats on the right in a white card, so a wide screen is used, not split in two equal halves.
 * On phones: the logo, a short headline, then the card.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  // The separate admin website (lib/portal.ts) shows a plain staff page instead of the vendor pitch.
  const portal = portalFor(await headers());
  const staffSite = portal === "admin";
  return (
    <main className="relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-brand-800">
      <Image
        src="/brand/auth-sunrise.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="auth-zoom -z-30 object-cover object-[30%_60%] brightness-[0.95] saturate-[1.1]"
      />
      {/* Green tint: deep on the left where the words are and behind the card, lighter over the sunrise. */}
      <div className="absolute inset-0 -z-20 bg-gradient-to-r from-brand-800/95 via-brand-800/70 via-45% to-brand-800/80" aria-hidden />
      <div className="absolute inset-0 -z-20 bg-gradient-to-t from-brand-800 via-transparent via-50% to-brand-800/40" aria-hidden />
      <FieldRows className="absolute inset-x-0 bottom-0 -z-10 h-[75%] w-full" />
      <div className="absolute left-[38%] top-[42%] -z-10 hidden size-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber300/20 blur-3xl lg:block" aria-hidden />

      <header className="auth-in mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12 lg:py-6">
        <Logo onDark caption={staffSite ? "Admin" : "Vendor portal"} />
        {!staffSite && <AuthSwitch />}
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-4 pb-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16 lg:px-12 lg:pb-10 xl:gap-24">
        {staffSite ? (
          <section className="text-white">
            <h2 className="auth-in mt-1 max-w-xl font-display text-[1.75rem] font-bold leading-[1.1] tracking-tight sm:text-5xl">
              Annadata <span className="text-amber300">admin</span>
            </h2>
            <p className="auth-in mt-4 hidden max-w-lg text-lg text-white/80 lg:block" style={{ animationDelay: "0.15s" }}>
              For the Annadata team: vendors, farmers, products and ads. Vendors use the vendor portal.
            </p>
          </section>
        ) : (
        <section className="text-white">
          <p
            className="auth-in hidden w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-micro font-semibold uppercase tracking-[0.16em] text-white/90 ring-1 ring-white/20 backdrop-blur sm:inline-flex"
            style={{ animationDelay: "0.1s" }}
          >
            <span className="size-1.5 rounded-full bg-amber300" aria-hidden />
            Free to join
          </p>
          <h2
            className="auth-in mt-1 font-display text-[1.75rem] font-bold leading-[1.1] tracking-tight text-balance max-w-2xl sm:mt-4 sm:text-5xl xl:text-[3.25rem] [@media(min-width:1024px)_and_(max-height:760px)]:text-[2.6rem]"
            style={{ animationDelay: "0.15s" }}
          >
            Grow your business with the <span className="text-amber300">farmers</span> of Andhra Pradesh and Telangana.
          </h2>
          <p className="auth-in mt-4 hidden max-w-lg text-lg text-white/80 lg:block" style={{ animationDelay: "0.25s" }}>
            List your seeds, fertilisers, machines and services once. Farmers in your districts find you in the Annadata app.
          </p>

          {/* How it works: a real order, so the steps are numbered */}
          <ol className="auth-in mt-10 hidden max-w-2xl grid-cols-3 gap-3 lg:grid [@media(max-height:780px)]:hidden" style={{ animationDelay: "0.35s" }}>
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-md bg-white/[0.07] p-4 ring-1 ring-white/15 backdrop-blur-md">
                <span className="flex size-8 items-center justify-center rounded-full bg-amber300 pt-0.5 font-display text-base font-bold leading-none text-brand-800">{i + 1}</span>
                <p className="mt-3 font-semibold">{s.title}</p>
                <p className="mt-0.5 text-sm leading-snug text-white/70">{s.text}</p>
              </li>
            ))}
          </ol>

          <ul className="auth-in mt-6 hidden flex-wrap gap-x-6 gap-y-2 text-sm text-white/80 lg:flex" style={{ animationDelay: "0.45s" }}>
            {TRUST.map((t) => (
              <li key={t.text} className="flex items-center gap-2">
                <t.icon className="size-4 text-amber300" aria-hidden />
                {t.text}
              </li>
            ))}
          </ul>
        </section>
        )}

        <section className="auth-in w-full" style={{ animationDelay: "0.2s" }}>
          <div className="rounded-[1.75rem] bg-surface p-6 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.55)] ring-1 ring-black/5 sm:p-9 [@media(min-width:1024px)_and_(max-height:800px)]:py-7">
            <div className="[&_h1]:font-display [&_h1]:text-[1.75rem] [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:tracking-tight [&_h1]:text-ink">
              <PlainCards>{children}</PlainCards>
            </div>
          </div>
        </section>
      </div>

      <p className="mx-auto w-full max-w-7xl px-5 pb-5 text-center text-micro text-white/55 sm:px-8 lg:px-12 lg:text-left">© Annadata · {staffSite ? "Admin" : portal === "vendor" ? "Vendor portal" : "Vendor portal and admin"}</p>
    </main>
  );
}
