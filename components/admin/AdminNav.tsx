"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Counts = {
  websiteOrders: number;
  teamOrders: number;
  schoolRequests: number;
};

type Item = {
  label: string;
  href: string;
  badge?: keyof Counts;
};

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Overview",
    items: [{ label: "Dashboard", href: "/admin" }],
  },
  {
    title: "Orders",
    items: [
      { label: "Website Orders", href: "/admin/orders", badge: "websiteOrders" },
      {
        label: "Staff & Agent Orders",
        href: "/admin/sales-orders",
        badge: "teamOrders",
      },
    ],
  },
  {
    title: "Catalogue",
    items: [
      { label: "Books", href: "/admin/books" },
      { label: "Discounts", href: "/admin/discounts" },
    ],
  },
  {
    title: "People & Schools",
    items: [
      { label: "Schools", href: "/admin/schools", badge: "schoolRequests" },
      { label: "Agent Schools", href: "/admin/agent-schools" },
      { label: "User Management", href: "/admin/users" },
    ],
  },
  {
    title: "Insights",
    items: [
      { label: "Analytics", href: "/admin/analytics" },
      { label: "Reports", href: "/admin/reports" },
      { label: "Audit Log", href: "/admin/audit" },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({
  counts,
  pathname,
  onNavigate,
}: {
  counts: Counts;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Admin navigation" className="space-y-5">
      {GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {group.title}
          </p>

          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const count = item.badge ? counts[item.badge] : 0;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "bg-green-50 text-green-700"
                        : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                  >
                    <span className="min-w-0 truncate">{item.label}</span>

                    {count > 0 && (
                      <span
                        className="shrink-0 rounded-full bg-green-600 px-2 py-0.5 text-xs font-semibold text-white"
                        title={`${count} waiting`}
                      >
                        <span className="sr-only">{count} waiting, </span>
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Footer({ email, actions }: { email: string; actions: ReactNode }) {
  return (
    <div className="border-t border-gray-200 bg-gray-50/70 p-4">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
        Signed in as
      </p>

      <p className="mb-3 truncate text-sm font-medium text-gray-700" title={email}>
        {email}
      </p>

      <div className="flex items-center gap-2">{actions}</div>
    </div>
  );
}

export default function AdminNav({
  counts,
  email,
  brand,
  actions,
  children,
}: {
  counts: Counts;
  email: string;
  brand: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  const closeRef = useRef<HTMLButtonElement>(null);

  // The phone menu closes by itself once you pick a page.
  const menuOpen = open && openedAt === pathname;

  useEffect(() => {
    if (!menuOpen) return;

    closeRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  const total = counts.websiteOrders + counts.teamOrders + counts.schoolRequests;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 lg:flex">
      {/* Computer and tablet: fixed side menu */}
      <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="border-b border-gray-100 px-5 py-5">{brand}</div>

        <div className="flex-1 overflow-y-auto p-4">
          <NavLinks counts={counts} pathname={pathname} />
        </div>

        <Footer email={email} actions={actions} />
      </aside>

      {/* Phone: top bar with a menu button */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-2 lg:hidden">
        <div className="min-w-0">{brand}</div>

        <button
          type="button"
          onClick={() => {
            setOpenedAt(pathname);
            setOpen(true);
          }}
          aria-expanded={menuOpen}
          aria-controls="admin-mobile-menu"
          className="relative flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          Menu
          {total > 0 && (
            <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-green-600" />
          )}
        </button>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/50"
          />

          <div
            id="admin-mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Admin menu"
            className="absolute inset-y-0 left-0 flex w-[85%] max-w-xs flex-col bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div className="min-w-0">{brand}</div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-gray-200 text-gray-700"
                aria-label="Close menu"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <NavLinks
                counts={counts}
                pathname={pathname}
                onNavigate={() => setOpen(false)}
              />
            </div>

            <Footer email={email} actions={actions} />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-10">{children}</main>
    </div>
  );
}
