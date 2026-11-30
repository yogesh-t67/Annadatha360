/**
 * One app, two websites: the vendor portal and the admin site (Annadata staff), told apart by the address.
 * Set both ADMIN_SITE_URL and VENDOR_SITE_URL (e.g. https://admin.example.com and https://vendor.example.com) to
 * split them; leave them empty for a single website with both areas (the old setup, still fine for development).
 * Each website keeps its own login cookies, so someone can be logged in to both at once in one browser.
 * Read at run time from the server's environment, so the same build works on every server.
 */

export type Portal = "admin" | "vendor" | "both";
export type Site = "admin" | "vendor";

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/** The address of a website (no trailing slash), or null when the two aren't split. */
export function siteUrl(site: Site): string | null {
  const url = site === "admin" ? process.env.ADMIN_SITE_URL : process.env.VENDOR_SITE_URL;
  return url && hostOf(url) ? url.replace(/\/+$/, "") : null;
}

/** Which website this request is for. Any other address of a split setup counts as the vendor (public) site. */
export function portalFor(headers: Headers): Portal {
  const admin = hostOf(process.env.ADMIN_SITE_URL);
  const vendor = hostOf(process.env.VENDOR_SITE_URL);
  if (!admin || !vendor) return "both";
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").toLowerCase();
  return host === admin ? "admin" : "vendor";
}

/** The website an account belongs on: staff ("platform") on the admin site, vendors on the vendor site. */
export function siteForUserType(userType: string): Site {
  return userType === "platform" ? "admin" : "vendor";
}
