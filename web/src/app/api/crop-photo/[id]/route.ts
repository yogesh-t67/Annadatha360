import type { NextRequest } from "next/server";

import { backend } from "@/lib/server/backend";

/**
 * Crop Passport photos: /api/crop-photo/12?size=thumb&exp=…&sig=… → backend /crop-history/photos/12?….
 * The signed link is the permission (no login), so the public passport page can show them too.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^\d+$/.test(id)) return new Response(null, { status: 404 });
  const res = await backend(`/crop-history/photos/${id}${request.nextUrl.search}`, { request, method: "GET" });
  if (!res.ok) return new Response(null, { status: res.status === 401 || res.status === 403 ? 410 : res.status });
  const headers = new Headers({ "cache-control": "private, max-age=86400" });
  for (const name of ["content-type", "x-content-type-options"]) {
    const value = res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(res.body, { status: 200, headers });
}
