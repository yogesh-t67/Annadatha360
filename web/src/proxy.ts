import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { portalFor, siteUrl, type Site } from "@/lib/portal";

/**
 * Sends people to the right place before a page loads: logged out → /login, staff → /admin, vendors → /vendor.
 * With separate admin and vendor websites (lib/portal.ts), each website shows only its own pages.
 * This is only for convenience. The backend checks the login and permissions on every request.
 */

const AREA_HOME: Record<string, string> = { platform: "/admin", vendor: "/vendor" };

/** Pages that belong to only one of the two websites. */
function siteOf(pathname: string): Site | null {
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/vendor") || pathname === "/register" || pathname.startsWith("/passport")) return "vendor";
  if (pathname === "/api/auth/register" || pathname === "/api/auth/google") return "vendor"; // vendor sign-up only
  return null;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const portal = portalFor(request.headers);
  const belongs = siteOf(pathname);
  if (portal !== "both" && belongs && belongs !== portal) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
    }
    return NextResponse.redirect(`${siteUrl(belongs)}${pathname}${search}`);
  }
  // Public pages: anyone may open them.
  if (pathname === "/register" || pathname.startsWith("/passport") || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const loggedIn = request.cookies.has("a360_rt");
  const home = AREA_HOME[request.cookies.get("a360_ut")?.value ?? ""] ?? "/login";

  if (pathname === "/") {
    return NextResponse.redirect(new URL(loggedIn ? home : "/login", request.url));
  }
  if (!loggedIn) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
  // Each kind of account has its own area.
  if ((pathname.startsWith("/admin") && home !== "/admin") || (pathname.startsWith("/vendor") && home !== "/vendor")) {
    return NextResponse.redirect(new URL(home, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/admin/:path*",
    "/vendor/:path*",
    "/account/:path*",
    "/register",
    "/passport/:path*",
    "/api/auth/register",
    "/api/auth/google",
  ],
};
