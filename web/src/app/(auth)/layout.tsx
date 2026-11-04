import { BadgeCheck, Languages, MapPinned } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";

import { Logo, PlainCards } from "@/components/ui";

const POINTS = [
  { icon: MapPinned, text: "Every district of Andhra Pradesh and Telangana" },
  { icon: Languages, text: "Farmers see your shop in Telugu and English" },
  { icon: BadgeCheck, text: "Verified vendors only: farmers buy with confidence" },
];

/**
 * Sign-in screens (login, register, invite, password reset). The same look on every screen:
 * - laptop and wider: the farm photo fills the left half, the form the right,
 * - tablet and phone: the photo is a band across the top and the form slides up over it as a sheet.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh flex-1 grid-cols-1 grid-rows-[auto_1fr] bg-surface lg:h-dvh lg:grid-cols-2 xl:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] lg:grid-rows-1">
      <aside className="relative h-56 overflow-hidden bg-brand-800 sm:h-80 lg:h-auto">
        <Image
          src="/brand/auth-sunrise.jpg"
          alt="Sunrise over paddy fields with palm trees in rural Telangana"
          fill
          priority
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="object-cover object-[center_60%] lg:object-center"
        />
        {/* Shade where the text sits (bottom, and the left where lines start) so it reads over branches and palms. */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/15 via-35% to-black/85" aria-hidden />
        <div className="absolute inset-0 hidden bg-gradient-to-tr from-black/60 via-black/15 via-55% to-transparent lg:block" aria-hidden />

        <div className="relative flex h-full flex-col justify-between p-5 pb-12 sm:p-8 sm:pb-14 lg:p-10 xl:p-14">
          <div className="inline-flex w-fit items-center rounded-full bg-white/95 py-1 pl-1 pr-4 shadow-lg backdrop-blur lg:origin-top-left lg:scale-125 lg:py-1.5 lg:pl-1.5 lg:pr-5">
            <Logo />
          </div>

          <div className="max-w-xl text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.5),0_2px_16px_rgb(0_0_0/0.45)]">
            <p className="hidden text-sm font-semibold uppercase tracking-[0.18em] text-white sm:block">Vendor portal</p>
            <h2 className="font-display text-xl font-bold leading-snug sm:mt-2 sm:text-3xl sm:leading-tight lg:mt-3 lg:text-4xl 2xl:text-5xl [@media(min-width:1024px)_and_(max-height:760px)]:text-4xl">
              Grow your business with the farmers of Andhra Pradesh and Telangana.
            </h2>
            <ul className="mt-8 hidden space-y-3 lg:block [@media(max-height:700px)]:hidden">
              {POINTS.map((p) => (
                <li key={p.text} className="flex items-center gap-3 text-base font-medium text-white">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-black/35 ring-1 ring-white/30 backdrop-blur">
                    <p.icon className="size-4.5" aria-hidden />
                  </span>
                  {p.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      <section className="relative z-10 -mt-6 flex flex-col rounded-t-3xl bg-surface lg:mt-0 lg:min-h-0 lg:overflow-y-auto lg:rounded-none">
        <div className="flex flex-1 flex-col px-5 pb-8 pt-7 sm:px-10 sm:pt-10 lg:justify-center lg:px-14 lg:py-6 xl:px-20">
          <div className="mx-auto w-full max-w-md">
            <div className="[&_h1]:font-display [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight sm:[&_h1]:text-3xl">
              <PlainCards>{children}</PlainCards>
            </div>
          </div>
        </div>
        <p className="px-5 pb-6 text-center text-xs text-muted sm:px-10 [@media(min-width:1024px)_and_(max-height:820px)]:hidden">© Annadata 360 · Vendor portal and admin</p>
      </section>
    </main>
  );
}
