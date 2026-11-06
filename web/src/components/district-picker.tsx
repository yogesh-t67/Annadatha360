"use client";

import clsx from "clsx";
import { Check, MapPin, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { STATE_NAMES } from "@/lib/vendor";

type State = keyof typeof STATE_NAMES;
export type DistrictOption = { code: string; name: string; state: State };

const STATES = Object.keys(STATE_NAMES) as State[];

/**
 * Choosing districts from every district of Andhra Pradesh and Telangana:
 * - the chosen ones always on top, removable with one click,
 * - one state at a time, with "x of N" so it's clear the whole state is listed,
 * - search across both states,
 * - read-only: just the chosen districts.
 */
export function DistrictPicker({
  districts,
  value,
  onChange,
  readOnly = false,
}: {
  districts: DistrictOption[];
  value: string[];
  onChange: (codes: string[]) => void;
  readOnly?: boolean;
}) {
  const byState = useMemo(() => {
    const out = {} as Record<State, DistrictOption[]>;
    for (const s of STATES) out[s] = districts.filter((d) => d.state === s).sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }, [districts]);
  const byCode = useMemo(() => new Map(districts.map((d) => [d.code, d])), [districts]);

  const chosen = new Set(value);
  const chosenList = value
    .map((c) => byCode.get(c))
    .filter((d): d is DistrictOption => !!d)
    .sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));
  const countIn = (s: State) => byState[s].filter((d) => chosen.has(d.code)).length;

  const [tab, setTab] = useState<State>(() => chosenList[0]?.state ?? "AP");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const toggle = (code: string) => onChange(chosen.has(code) ? value.filter((c) => c !== code) : [...value, code]);
  const setMany = (codes: string[], on: boolean) =>
    onChange(on ? [...new Set([...value, ...codes])] : value.filter((c) => !codes.includes(c)));

  if (readOnly) {
    return (
      <div className="space-y-3">
        <Summary states={STATES.map((s) => ({ state: s, chosen: countIn(s), total: byState[s].length }))} total={chosenList.length} />
        {chosenList.length ? (
          <ul className="flex flex-wrap gap-2">
            {chosenList.map((d) => (
              <li key={d.code} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-sm">
                <MapPin className="size-3.5 text-brand-700" aria-hidden />
                {d.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No districts chosen.</p>
        )}
      </div>
    );
  }

  const results = q
    ? STATES.flatMap((s) => byState[s].filter((d) => d.name.toLowerCase().includes(q)))
    : byState[tab];
  const allOn = results.length > 0 && results.every((d) => chosen.has(d.code));

  return (
    <div className="space-y-4">
      {/* Chosen, always visible */}
      <div className="rounded-lg border border-line bg-canvas p-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-sm font-medium">
            Your districts <span className="font-normal text-muted">({chosenList.length})</span>
          </p>
          {chosenList.length > 0 && (
            <button type="button" className="text-sm text-muted hover:text-danger" onClick={() => onChange([])}>
              Remove all
            </button>
          )}
        </div>
        {chosenList.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {chosenList.map((d) => (
              <li key={d.code}>
                <button
                  type="button"
                  onClick={() => toggle(d.code)}
                  className="group inline-flex items-center gap-1 rounded-full border border-brand-600/40 bg-surface py-1 pl-3 pr-2 text-sm text-ink hover:border-danger/50"
                  aria-label={`Remove ${d.name}`}
                >
                  {d.name}
                  <X className="size-3.5 text-muted group-hover:text-danger" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">None yet. Pick the districts where farmers can buy from you or hire you.</p>
        )}
      </div>

      {/* State tabs + search */}
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="State" className="flex rounded-lg border border-line bg-canvas p-1 sm:inline-flex">
          {STATES.map((s) => {
            const on = !q && tab === s;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTab(s);
                  setQuery("");
                }}
                className={clsx(
                  "flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition sm:flex-none",
                  on ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {STATE_NAMES[s]}
                <span
                  className={clsx(
                    "rounded-full px-1.5 text-micro tabular-nums",
                    countIn(s) ? "bg-brand-50 text-brand-700" : "bg-line/60 text-muted",
                  )}
                >
                  {countIn(s)}/{byState[s].length}
                </span>
              </button>
            );
          })}
        </div>
        <label className="relative block sm:w-72">
          <span className="sr-only">Search districts</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search both states"
            className="block h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-muted/70 focus:border-brand-600"
          />
        </label>
      </div>

      {/* List header */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <p className="text-muted">
          {q
            ? `${results.length} ${results.length === 1 ? "district matches" : "districts match"} “${query.trim()}”`
            : `All ${byState[tab].length} districts of ${STATE_NAMES[tab]}`}
        </p>
        {results.length > 0 && (
          <button
            type="button"
            className="shrink-0 font-medium text-brand-700 hover:underline"
            onClick={() => setMany(results.map((d) => d.code), !allOn)}
          >
            {allOn ? "Clear these" : q ? "Select these" : "Select all"}
          </button>
        )}
      </div>

      {/* Districts */}
      {results.length ? (
        <ul className="grid auto-rows-fr grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {results.map((d) => {
            const on = chosen.has(d.code);
            return (
              <li key={d.code}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(d.code)}
                  className={clsx(
                    "flex h-full min-h-11 w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm leading-snug transition",
                    on ? "border-brand-600 bg-brand-50 font-medium text-ink" : "border-line bg-surface hover:border-brand-600/50 hover:bg-canvas",
                  )}
                >
                  <span
                    className={clsx(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border",
                      on ? "border-brand-600 bg-brand-600 text-white" : "border-line",
                    )}
                    aria-hidden
                  >
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    {d.name}
                    {q && <span className="block text-micro font-normal text-muted">{STATE_NAMES[d.state]}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
          No district by that name. Check the spelling, e.g. “Ananthapuramu”, “Hanumakonda”.
        </p>
      )}
    </div>
  );
}

function Summary({ states, total }: { states: { state: State; chosen: number; total: number }[]; total: number }) {
  return (
    <p className="text-sm text-muted">
      You serve <span className="font-medium text-ink">{total}</span> {total === 1 ? "district" : "districts"}
      {states.map((s) => (
        <span key={s.state}>
          {" · "}
          {STATE_NAMES[s.state]} {s.chosen} of {s.total}
        </span>
      ))}
    </p>
  );
}
