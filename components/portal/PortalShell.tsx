"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTextSize } from "@/components/admin/useTextSize";
import TextSizeControl from "@/components/portal/TextSizeControl";

export type PortalNavItem = {
  label: string;
  href: string;
  /** SVG path for the icon (24 x 24 outline). */
  icon: string;
  /** Highlights the main job (placing an order). */
  primary?: boolean;
  /** Not "active" on this sub-path, for example the "new order" page. */
  exclude?: string;
};

function isActive(pathname: string, item: PortalNavItem, homeHref: string) {
  if (item.exclude && pathname.startsWith(item.exclude)) return false;
  if (item.href === homeHref) return pathname === homeHref;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

/**
 * Shared page frame for the staff and agent portals: header, large menu on
 * computers, a big tab bar at the bottom on phones, and a text size control.
 */
export default function PortalShell({
  homeHref,
  navLabel,
  name,
  nav,
  brand,
  actions,
  children,
}: {
  homeHref: string;
  navLabel: string;
  name: string;
  nav: PortalNavItem[];
  brand: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [textSize, setTextSize] = useTextSize();

  return (
    <div className="min-h-screen bg-gray-50 pb-24 text-gray-900 md:pb-0">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 md:px-10 md:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {brand}
              <p className="mt-1 truncate text-base text-gray-700">{name}</p>
            </div>

            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <nav
              aria-label={navLabel}
              className="hidden flex-wrap gap-2 md:flex"
            >
              {nav.map((item) => {
                const active = isActive(pathname, item, homeHref);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-base font-semibold transition ${
                      item.primary
                        ? "bg-green-700 text-white hover:bg-green-800"
                        : active
                          ? "bg-green-50 text-green-700 ring-1 ring-green-200"
                          : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    <Icon path={item.icon} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <TextSizeControl size={textSize} onChange={setTextSize} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:px-10 md:py-10">
        {children}
      </main>

      {/* Phones: big tabs along the bottom of the screen */}
      <nav
        aria-label={`${navLabel} (phone)`}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="mx-auto flex max-w-xl">
          {nav.map((item) => {
            const active = isActive(pathname, item, homeHref);

            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 text-xs font-semibold leading-tight transition ${
                    active
                      ? "bg-green-50 text-green-700"
                      : item.primary
                        ? "text-green-700"
                        : "text-gray-600"
                  }`}
                >
                  <Icon path={item.icon} />
                  <span className="text-center">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
