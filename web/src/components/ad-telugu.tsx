"use client";

import { Field } from "@/components/ui";
import type { AdTelugu } from "@/lib/promotions";

/** The ad's words in Telugu for Telugu-reading farmers. Any box left empty is translated automatically. */
export function TeluguFields({
  value,
  onChange,
  english,
  auto,
}: {
  value: AdTelugu;
  onChange: (next: AdTelugu) => void;
  /** The English each box is the Telugu of; a box is shown only when there is English for it. */
  english: AdTelugu;
  /** The automatic translation already made, shown as the placeholder. */
  auto?: AdTelugu;
}) {
  const rows: [keyof AdTelugu, string][] = [
    ["vendor_name", "Shop name in Telugu"],
    ["brand", "Brand in Telugu"],
    ["unit", "Pack size in Telugu"],
    ["headline", "Message in Telugu"],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows
        .filter(([key]) => english[key])
        .map(([key, label]) => (
          <Field
            key={key}
            label={label}
            optional
            lang="te"
            maxLength={key === "vendor_name" ? 160 : key === "brand" ? 80 : 60}
            value={value[key] ?? ""}
            onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            placeholder={auto?.[key] ?? "Translated automatically"}
            hint={`For “${english[key]}”`}
          />
        ))}
    </div>
  );
}
