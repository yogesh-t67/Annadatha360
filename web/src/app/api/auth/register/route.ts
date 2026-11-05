import type { NextRequest } from "next/server";

import { backend, finishSignIn, forbiddenOrigin, sameOrigin } from "@/lib/server/backend";

/** Vendor sign-up with a password: the account is ready at once, so the login cookies are set right here. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return forbiddenOrigin();
  const res = await backend("/erp/vendors/register", {
    request,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await request.text(),
  });
  return finishSignIn(res);
}
