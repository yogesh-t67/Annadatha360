import type { NextRequest } from "next/server";

import { portalFor } from "@/lib/portal";
import { json } from "@/lib/server/backend";

/**
 * Settings the browser may know, read from the server's environment when the app runs (not baked in at build),
 * so the same image works on every server and keys can change without a rebuild.
 */
export function GET(request: NextRequest) {
  return json({
    portal: portalFor(request.headers), // "admin" | "vendor" | "both" (one website for everyone)
    turnstile_site_key: process.env.TURNSTILE_SITE_KEY ?? "",
    google_client_id: process.env.GOOGLE_CLIENT_ID ?? "", // empty: no "Continue with Google" button
  });
}
