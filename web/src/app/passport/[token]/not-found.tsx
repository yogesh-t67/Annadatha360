import { Link2Off } from "lucide-react";

import { Logo } from "@/components/ui";

/** The link is wrong, or the farmer stopped sharing this Crop Passport. */
export default function PassportNotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-canvas px-4 py-16 text-center">
      <Logo caption="Crop Passport" />
      <div className="max-w-md rounded-md border border-line bg-surface px-6 py-10 shadow-sm">
        <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-brand-50">
          <Link2Off className="size-7 text-brand-700" aria-hidden />
        </span>
        <h1 className="font-display text-h2 font-bold">This Crop Passport isn&apos;t available</h1>
        <p className="mt-2 text-body text-muted">The link may be mistyped, or the farmer has stopped sharing it. Ask the farmer for a new link.</p>
        <p lang="te" className="mt-3 text-caption text-muted">
          ఈ పంట పాస్‌పోర్ట్ అందుబాటులో లేదు. కొత్త లింక్ కోసం రైతును అడగండి.
        </p>
      </div>
    </div>
  );
}
