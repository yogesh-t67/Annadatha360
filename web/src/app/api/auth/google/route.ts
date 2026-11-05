import type { NextRequest } from "next/server";

import { backend, finishSignIn, forbiddenOrigin, sameOrigin } from "@/lib/server/backend";

/** "Continue with Google": the backend checks Google's token; a new vendor sends their business details too. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return forbiddenOrigin();
  const res = await backend("/erp/auth/google", {
    request,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await request.text(),
  });
  return finishSignIn(res);
}
