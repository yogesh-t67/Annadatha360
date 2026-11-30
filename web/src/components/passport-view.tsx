import clsx from "clsx";
import { BadgeCheck, Bug, Camera, Droplets, FlaskConical, Pencil, SprayCan, Sprout, Wheat, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui";
import {
  ADVICE_LOOK,
  type Advice,
  type Passport,
  photoSrc,
  PRODUCT_STATUS,
  type Safety,
  SAFETY_CHECKS,
  safetyBadge,
  SEASON_LABELS,
} from "@/lib/passport";

/**
 * One season's Crop Passport: what was done on the crop and how it checks against the rule book. Used by the buyer
 * pages, the admin market and the public link (which can be in Telugu). Renders on the server or in the browser.
 */

export type PassportLang = "en" | "te";

const KIND_ICON: Record<string, LucideIcon> = {
  sowing: Sprout,
  fertilizer: FlaskConical,
  pesticide: SprayCan,
  disease: Bug,
  irrigation: Droplets,
  harvest: Wheat,
  photo: Camera,
};

const KIND_TINT: Record<string, string> = {
  sowing: "bg-tint-leaf-bg text-brand-700",
  fertilizer: "bg-tint-sun-bg text-warning",
  pesticide: "bg-tint-clay-bg text-danger",
  disease: "bg-tint-clay-bg text-danger",
  irrigation: "bg-tint-water-bg text-info",
  harvest: "bg-tint-sun-bg text-warning",
  photo: "bg-tint-stone-bg text-muted",
};

const T = {
  en: {
    kinds: { sowing: "Sowing", fertilizer: "Fertiliser", pesticide: "Spray", disease: "Pest / disease", irrigation: "Water", harvest: "Harvest", photo: "Field photo" } as Record<string, string>,
    checks: { no_banned: "No banned chemicals", approved_only: "Approved for this crop", waiting_respected: "Waiting period respected" } as Record<string, string>,
    words: { ok: "Yes", warn: "Check", fail: "No", unknown: "Not known", pending: "Still waiting" } as Record<string, string>,
    growing: "Growing",
    harvested: "Harvested",
    acres: "acres",
    sown: "Sown",
    notSown: "Sowing date not logged",
    farmer: "Farmer",
    safeFrom: "Safe to harvest from",
    harvestedOn: "Harvested on",
    entries: (n: number, v: number, e: number) =>
      [`${n} entr${n === 1 ? "y" : "ies"}`, v ? `${v} verified` : "", e ? `${e} edited later` : ""].filter(Boolean).join(" · "),
    timeline: "What was done",
    day: (n: number) => `Day ${n}`,
    verified: "Verified",
    edited: "Edited later",
    matched: "Matched to",
    notReviewed: "Rule not yet checked by our agronomist",
    noEntries: "No entries in this season yet.",
    photo: "Photo",
    cropChecks: "Crop check photos",
    cropChecksNote: "Photos the farmer took with Crop Diagnosis this season.",
    healthy: "Healthy",
  },
  te: {
    kinds: { sowing: "విత్తనం", fertilizer: "ఎరువు", pesticide: "పిచికారీ", disease: "పురుగు / తెగులు", irrigation: "నీటి తడి", harvest: "కోత", photo: "పొలం ఫోటో" } as Record<string, string>,
    checks: { no_banned: "నిషేధిత రసాయనాలు లేవు", approved_only: "ఈ పంటకు ఆమోదించిన మందులే", waiting_respected: "కోతకు ముందు గడువు పాటించారు" } as Record<string, string>,
    words: { ok: "అవును", warn: "చూడండి", fail: "లేదు", unknown: "తెలియదు", pending: "ఇంకా గడువు ఉంది" } as Record<string, string>,
    growing: "పెరుగుతోంది",
    harvested: "కోత పూర్తి",
    acres: "ఎకరాలు",
    sown: "విత్తిన తేదీ",
    notSown: "విత్తిన తేదీ నమోదు కాలేదు",
    farmer: "రైతు",
    safeFrom: "కోతకు సురక్షిత తేదీ",
    harvestedOn: "కోసిన తేదీ",
    entries: (n: number, v: number, e: number) =>
      [`${n} నమోదులు`, v ? `${v} ధృవీకరించినవి` : "", e ? `${e} తర్వాత మార్చినవి` : ""].filter(Boolean).join(" · "),
    timeline: "పంటపై చేసిన పనులు",
    day: (n: number) => `${n}వ రోజు`,
    verified: "ధృవీకరించబడింది",
    edited: "తర్వాత మార్చారు",
    matched: "సరిపోలిన మందు",
    notReviewed: "ఈ నియమాన్ని మా నిపుణులు ఇంకా తనిఖీ చేయలేదు",
    noEntries: "ఈ సీజన్‌లో ఇంకా నమోదులు లేవు.",
    photo: "ఫోటో",
    cropChecks: "పంట పరీక్ష ఫోటోలు",
    cropChecksNote: "ఈ సీజన్‌లో రైతు పంట సమస్య గుర్తింపుతో తీసిన ఫోటోలు.",
    healthy: "ఆరోగ్యంగా ఉంది",
  },
};

const fmtDay = (iso: string | null, lang: PassportLang) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/** The three safety checks as badges. */
export function SafetyBadges({ safety, lang = "en", compact }: { safety: Safety | null; lang?: PassportLang; compact?: boolean }) {
  if (!safety) return <Badge>{lang === "te" ? "పంట వివరాలు లేవు" : "No crop passport"}</Badge>;
  const t = T[lang];
  return (
    <div className="flex flex-wrap gap-1.5">
      {SAFETY_CHECKS.map(({ key }) => {
        const state = safety[key];
        const b = safetyBadge(state);
        return (
          <Badge key={key} tone={b.tone} dot>
            {t.checks[key]}
            {state !== "ok" && <span className="font-normal">{compact ? `: ${t.words[state]}` : ` · ${t.words[state]}`}</span>}
          </Badge>
        );
      })}
    </div>
  );
}

export function AdviceLine({ a, lang = "en" }: { a: Advice; lang?: PassportLang }) {
  return (
    <li className={clsx("rounded-sm border px-2.5 py-1.5 text-caption", ADVICE_LOOK[a.level] ?? ADVICE_LOOK.info)}>
      {a.text}
      {!a.reviewed && <span className="mt-0.5 block text-micro opacity-80">{T[lang].notReviewed}</span>}
    </li>
  );
}

export function PassportView({
  passport: p,
  lang = "en",
  showFarmer = true,
}: {
  passport: Passport;
  lang?: PassportLang;
  showFarmer?: boolean;
}) {
  const t = T[lang];
  const s = p.safety;
  const place = [p.place.village, p.place.mandal, p.place.district].filter(Boolean).join(", ");
  const facts = [
    `${SEASON_LABELS[p.season] ?? p.season} ${p.year}`,
    p.acres != null ? `${p.acres.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${t.acres}` : null,
    place || null,
    showFarmer ? `${t.farmer}: ${p.farmer_name}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-h1 font-bold leading-tight">{p.crop?.name ?? "—"}</h2>
            <p className="mt-1 text-caption text-muted">{facts.join(" · ")}</p>
          </div>
          <Badge tone={p.status === "harvested" ? "brand" : "success"} dot>
            {p.status === "harvested" ? t.harvested : t.growing}
          </Badge>
        </div>

        <dl className="mt-4 grid gap-3 text-caption sm:grid-cols-3">
          <div className="rounded-sm bg-canvas px-3 py-2">
            <dt className="text-micro text-muted">{t.sown}</dt>
            <dd className="font-semibold">{p.sowing_date ? fmtDay(p.sowing_date, lang) : <span className="font-normal text-muted">{t.notSown}</span>}</dd>
          </div>
          {s.safe_from && (
            <div className="rounded-sm bg-canvas px-3 py-2">
              <dt className="text-micro text-muted">{t.safeFrom}</dt>
              <dd className="font-semibold">{fmtDay(s.safe_from, lang)}</dd>
            </div>
          )}
          {s.harvested_on && (
            <div className="rounded-sm bg-canvas px-3 py-2">
              <dt className="text-micro text-muted">{t.harvestedOn}</dt>
              <dd className="font-semibold">{fmtDay(s.harvested_on, lang)}</dd>
            </div>
          )}
        </dl>

        <div className="mt-4">
          <SafetyBadges safety={s} lang={lang} />
          <p className="mt-2 text-micro text-muted">{t.entries(s.entries, s.verified_entries, s.edited_entries)}</p>
        </div>

        {s.advice.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {s.advice.map((a, i) => (
              <AdviceLine key={`${a.code}-${i}`} a={a} lang={lang} />
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-md border border-line bg-surface p-5 shadow-sm">
        <h2 className="mb-4 font-display text-h2 font-bold">{t.timeline}</h2>
        {p.entries.length === 0 ? (
          <p className="text-body text-muted">{t.noEntries}</p>
        ) : (
          <ol className="relative space-y-5 before:absolute before:inset-y-2 before:left-[17px] before:w-px before:bg-line">
            {p.entries.map((e) => {
              const Icon = KIND_ICON[e.kind] ?? Camera;
              const status = e.product_status ? PRODUCT_STATUS[e.product_status] : null;
              const amount = e.quantity != null ? `${e.quantity.toLocaleString("en-IN", { maximumFractionDigits: 2 })}${e.unit ? ` ${e.unit}` : ""}` : null;
              return (
                <li key={e.id} className="relative flex gap-3 break-inside-avoid">
                  <span className={clsx("relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-4 ring-surface", KIND_TINT[e.kind] ?? KIND_TINT.photo)}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-micro text-muted">
                      {fmtDay(e.happened_on, lang)}
                      {e.day != null && e.day >= 0 && <> · {t.day(e.day)}</>} · {t.kinds[e.kind] ?? e.kind}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="font-medium">{e.name || t.kinds[e.kind] || e.kind}</p>
                      {amount && <span className="text-caption text-muted">{amount}</span>}
                      {e.verified && (
                        <Badge tone="brand">
                          <BadgeCheck className="size-3" aria-hidden /> {t.verified}
                        </Badge>
                      )}
                      {e.edited && (
                        <Badge>
                          <Pencil className="size-3" aria-hidden /> {t.edited}
                        </Badge>
                      )}
                    </div>
                    {e.treatment && <p className="mt-0.5 text-caption text-muted">{e.treatment}</p>}
                    {e.product && (
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-caption">
                        <span className="text-muted">{t.matched}</span>
                        <span className="font-medium">{e.product}</span>
                        {status && <Badge tone={status.tone}>{status.label}</Badge>}
                      </p>
                    )}
                    {e.notes && <p className="mt-1 text-caption">{e.notes}</p>}
                    {e.advice.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {e.advice.map((a, i) => (
                          <AdviceLine key={`${a.code}-${i}`} a={a} lang={lang} />
                        ))}
                      </ul>
                    )}
                    {e.photos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {e.photos.map((ph, i) => (
                          <a key={i} href={photoSrc(ph.url)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-sm ring-1 ring-line hover:ring-brand-600">
                            {/* eslint-disable-next-line @next/next/no-img-element -- signed photo link through our server, not a static asset */}
                            <img src={photoSrc(ph.thumb_url)} alt={`${t.photo}: ${e.name || t.kinds[e.kind] || ""}`} loading="lazy" className="size-20 object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {(p.crop_checks?.length ?? 0) > 0 && (
        <section className="rounded-md border border-line bg-surface p-5 shadow-sm">
          <h3 className="font-semibold">{t.cropChecks}</h3>
          <p className="mt-0.5 text-caption text-muted">{t.cropChecksNote}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {p.crop_checks!.map((c, i) => (
              <a key={i} href={photoSrc(c.photo.url)} target="_blank" rel="noreferrer" className="block w-28 overflow-hidden rounded-sm ring-1 ring-line hover:ring-brand-600">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed photo link through our server, not a static asset */}
                <img src={photoSrc(c.photo.thumb_url)} alt={`${t.photo} ${c.taken_on}`} loading="lazy" className="size-28 object-cover" />
                <span className="block px-1.5 py-1 text-micro">
                  {new Date(c.taken_on).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} ·{" "}
                  {c.health_status === "healthy" ? t.healthy : (c.issue ?? "")}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <p className="rounded-sm bg-canvas px-4 py-3 text-micro text-muted">{p.disclaimer}</p>
    </div>
  );
}
