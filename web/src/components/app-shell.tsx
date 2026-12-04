"use client";

import clsx from "clsx";
import {
  BadgeCheck,
  BookOpenCheck,
  ClipboardList,
  IdCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Megaphone,
  Package,
  ScrollText,
  ShoppingBag,
  TrendingUp,
  Sprout,
  Store,
  UserCog,
  Users,
  Wheat,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useState } from "react";
import useSWR from "swr";

import { Logo, Spinner } from "@/components/ui";
import { VerifyBanner } from "@/components/verify-banner";
import { fetcher, type Schemas } from "@/lib/api";
import { useVendorSignals } from "@/lib/vendor-signals";

export type Me = Schemas["MeOut"] & { must_change_password?: boolean };

type NavItem = { href: string; label: string; icon: LucideIcon; permission?: string; count?: number; short?: string };

// Menu items are added here as each part of the ERP is built.
const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/vendors", label: "Vendors", icon: Store, permission: "vendors.view" },
  { href: "/admin/farmers", label: "Farmers", icon: Sprout, permission: "farmers.view" },
  { href: "/admin/listings", label: "Products", icon: Package, permission: "catalog.review" },
  { href: "/admin/mart", label: "AgriMart", icon: ShoppingBag, permission: "catalog.review" },
  { href: "/admin/promotions", label: "Promotions", icon: Megaphone, permission: "promotions.view" },
  { href: "/admin/produce", label: "Crop market", icon: Wheat, permission: "produce.view" },
  { href: "/admin/rules", label: "Rule book", icon: BookOpenCheck, permission: "rules.manage" },
  { href: "/admin/licences", label: "Licences", icon: BadgeCheck, permission: "vendors.view" },
  { href: "/admin/id-verify", label: "ID verification", icon: IdCard, permission: "id.verify" },
  { href: "/admin/users", label: "Users", icon: Users, permission: "users.manage" },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, permission: "audit.view" },
];
const COMMON_NAV: NavItem[] = [{ href: "/account", label: "My account", icon: UserCog }];

/** The vendor menu: day-to-day work first, the business's own details after. Counts are things to fix. */
function vendorNav(approved: boolean, counts: { listings: number; licences: number; promote: number }): NavItem[][] {
  return [
    [
      { href: "/vendor", label: "Overview", short: "Home", icon: LayoutDashboard },
      { href: "/vendor/listings", label: "Products", icon: Package, permission: "vendor.catalog.edit", count: counts.listings },
      { href: "/vendor/orders", label: "Orders", icon: ShoppingBag, permission: "vendor.catalog.edit" },
      { href: "/vendor/sales", label: "Sales", icon: TrendingUp, permission: "vendor.catalog.edit" },
      { href: "/vendor/promote", label: "Promote", icon: Megaphone, permission: "vendor.promote", count: counts.promote },
      { href: "/vendor/licences", label: "Licences", icon: BadgeCheck, permission: "vendor.profile.edit", count: counts.licences },
    ],
    [
      {
        href: "/vendor/application",
        label: approved ? "Business profile" : "Application",
        icon: approved ? Store : ClipboardList,
        permission: "vendor.profile.edit",
      },
      ...COMMON_NAV,
    ],
  ];
}

const MeContext = createContext<Me | null>(null);

/** The logged-in person, for any page inside the app shell. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside AppShell");
  return me;
}

export function can(me: Me, permission?: string) {
  return !permission || me.permissions.includes(permission);
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears the previous user's data
  window.location.assign("/login");
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { data: me, error } = useSWR<Me>("/me", fetcher, { revalidateOnFocus: false });
  const signals = useVendorSignals(me ?? null);

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted">
        Couldn&apos;t load your account. <button className="ml-1 text-brand-700 underline" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const isVendor = me.user_type !== "platform";
  const approved = signals.vendor ? signals.vendor.status === "approved" || signals.vendor.status === "suspended" : false;
  const groups = (isVendor ? vendorNav(approved, signals.counts) : [ADMIN_NAV, COMMON_NAV]).map((g) =>
    g.filter((item) => can(me, item.permission)),
  );
  const isActive = (href: string) => pathname === href || (href !== "/admin" && href !== "/vendor" && pathname.startsWith(href));
  const business = isVendor ? signals.vendor?.trade_name : "Annadata team";

  const sidebar = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-5">
      {groups.map((items, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {i > 0 && <p className="px-3 pb-1.5 text-micro font-semibold uppercase tracking-[0.12em] text-white/70">{isVendor ? "Your business" : "You"}</p>}
          {items.map(({ href, label, icon: Icon, count }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "group relative flex items-center gap-3 rounded-sm px-3 py-2.5 text-caption font-medium transition-colors",
                  active ? "bg-white/12 text-white" : "text-white/70 hover:bg-white/6 hover:text-white",
                )}
              >
                {active && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent" aria-hidden />}
                <Icon className={clsx("size-[18px]", active ? "text-white" : "text-white/55 group-hover:text-white/80")} aria-hidden />
                {label}
                {!!count && (
                  <span className="ml-auto min-w-6 rounded-full bg-accent px-1.5 py-px text-center text-micro font-bold text-white tabular-nums">
                    {count}
                    <span className="sr-only"> to fix</span>
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 p-3">
      <div className="flex items-center gap-3 px-2 py-1.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">{initials(me.full_name)}</span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{me.full_name}</p>
          <p className="truncate text-micro text-white/55">{business ?? me.email}</p>
        </div>
      </div>
      <button
        onClick={logout}
        className="mt-1 flex w-full items-center gap-3 rounded-sm px-3 py-2 text-sm text-white/65 transition-colors hover:bg-white/6 hover:text-white"
      >
        <LogOut className="size-4" aria-hidden /> Log out
      </button>
    </div>
  );

  const brand = <Logo onDark caption={isVendor ? "Vendor portal" : "Admin panel"} />;

  // Phones: the four most used vendor pages sit in a bar at the bottom, the rest stay in the menu.
  const tabs = isVendor ? groups[0].slice(0, 3) : [];

  return (
    <MeContext value={me}>
      <div className="flex min-h-screen flex-1">
        {/* Desktop sidebar */}
        {/* The column runs the full page height; the menu inside stays in view while the page scrolls. */}
        <div className="hidden w-64 shrink-0 bg-brand-800 md:block">
          <aside className="sticky top-0 flex h-screen flex-col">
            <div className="flex h-16 items-center border-b border-white/10 px-5">{brand}</div>
            {sidebar}
            {footer}
          </aside>
        </div>

        {/* Phone: top bar + slide-in menu + bottom tabs */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur md:hidden">
            <Logo />
            <button aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-sm p-2 hover:bg-canvas">
              <Menu className="size-5" />
            </button>
          </header>
          {open && (
            <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
              <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-brand-800 shadow-xl">
                <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
                  {brand}
                  <button aria-label="Close menu" onClick={() => setOpen(false)} className="rounded-sm p-2 text-white/80 hover:bg-white/10">
                    <X className="size-5" />
                  </button>
                </div>
                {sidebar}
                {footer}
              </aside>
            </div>
          )}
          <main className={clsx("mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8", tabs.length > 0 && "pb-24 md:pb-8")}>
            {isVendor && !me.email_verified && <VerifyBanner email={me.email} />}
            {me.must_change_password && pathname !== "/account" && (
              <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
                <span>You&apos;re using a temporary password from an Annadata admin. Please choose your own now.</span>
                <Link href="/account" className="font-semibold underline">
                  Change password
                </Link>
              </div>
            )}
            {children}
          </main>
          {tabs.length > 0 && (
            <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
              {tabs.map(({ href, label, short, icon: Icon, count }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={clsx("relative flex flex-col items-center gap-0.5 py-2.5 text-micro font-semibold", active ? "text-brand-700" : "text-muted")}
                  >
                    <span className="relative">
                      <Icon className="size-5" aria-hidden />
                      {!!count && <span className="absolute -right-2 -top-1 size-2.5 rounded-full border-2 border-surface bg-accent" aria-label={`${count} to fix`} />}
                    </span>
                    {short ?? label}
                  </Link>
                );
              })}
              <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2.5 text-micro font-semibold text-muted">
                <Menu className="size-5" aria-hidden />
                More
              </button>
            </nav>
          )}
        </div>
      </div>
    </MeContext>
  );
}
