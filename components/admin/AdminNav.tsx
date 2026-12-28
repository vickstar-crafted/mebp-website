"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TEXT_SIZES, useTextSize, type TextSize } from "@/components/admin/useTextSize";

type Counts = {
  websiteOrders: number;
  teamOrders: number;
  schoolRequests: number;
  needApproval: number;
  pendingCollections: number;
  counterAttention: number;
};

type Item = {
  label: string;
  hint: string;
  href: string;
  icon: string;
  badge?: keyof Counts;
};

const GROUPS: { title: string | null; items: Item[] }[] = [
  {
    title: null,
    items: [
      {
        label: "Home",
        hint: "Today at a glance",
        href: "/admin",
        icon: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
      },
    ],
  },
  {
    title: "Orders",
    items: [
      {
        label: "Customer Orders",
        hint: "Sent from the website",
        href: "/admin/orders",
        badge: "websiteOrders",
        icon: "M3 7l9 5 9-5M3 7v10l9 5 9-5V7M3 7l9-5 9 5",
      },
      {
        label: "Staff & Agent Orders",
        hint: "Recorded by your team",
        href: "/admin/sales-orders",
        badge: "teamOrders",
        icon: "M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5",
      },
      {
        label: "Payments to Confirm",
        hint: "Money your staff collected",
        href: "/admin/collections",
        badge: "pendingCollections",
        icon: "M3 7h18v10H3zM3 11h18M7 15h3",
      },
      {
        label: "Invoices",
        hint: "What your clerk prints",
        href: "/admin/invoices",
        icon: "M7 3h8l4 4v14H7zM14 3v5h5M10 13h6M10 17h6",
      },
      {
        label: "Counter Invoices",
        hint: "Sent from the offline desk",
        href: "/admin/counter-invoices",
        badge: "counterAttention",
        icon: "M4 6h16v10H4zM8 20h8M12 16v4M9 11l2 2 4-4",
      },
      {
        label: "Who Owes Us",
        hint: "Unpaid balances",
        href: "/admin/debtors",
        icon: "M12 3v18M16 7.5C16 6 14.2 5 12 5s-4 1-4 2.5S9.8 10 12 10s4 1 4 2.5S14.2 15 12 15s-4-1-4-2.5",
      },
    ],
  },
  {
    title: "Books & Prices",
    items: [
      {
        label: "Books",
        hint: "Prices, stock and covers",
        href: "/admin/books",
        icon: "M4 4h14a2 2 0 012 2v14H6a2 2 0 01-2-2zM4 18a2 2 0 012-2h14",
      },
      {
        label: "Discounts",
        hint: "For staff and agents",
        href: "/admin/discounts",
        icon: "M5 19L19 5M7.5 8.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM16.5 18.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z",
      },
    ],
  },
  {
    title: "Schools & People",
    items: [
      {
        label: "Schools",
        hint: "Registered schools and requests",
        href: "/admin/schools",
        badge: "schoolRequests",
        icon: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6",
      },
      {
        label: "Staff & Agents",
        hint: "Invite and manage your team",
        href: "/admin/users",
        icon: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-6 8-6s8 2 8 6",
      },
    ],
  },
  {
    title: "Reports",
    items: [
      {
        label: "Order Trends",
        hint: "Charts of how orders are going",
        href: "/admin/analytics",
        icon: "M4 20V10M10 20V4M16 20v-7M22 20H2",
      },
      {
        label: "Reports",
        hint: "Money owed, received, downloads",
        href: "/admin/reports",
        icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7",
      },
      {
        label: "Activity History",
        hint: "Who did what, and when",
        href: "/admin/audit",
        icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
      },
    ],
  },
  {
    title: "Need a hand?",
    items: [
      {
        label: "How do I...?",
        hint: "Step-by-step guides",
        href: "/admin/help",
        icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17h.01",
      },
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
        <div key={group.title ?? "home"}>
          {group.title && (
            <p className="mb-1.5 px-3 text-xs font-bold uppercase tracking-wider text-gray-500">
              {group.title}
            </p>
          )}

          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const count = item.badge ? counts[item.badge] : 0;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition ${
                      active
                        ? "bg-green-50 text-green-700 ring-1 ring-green-200"
                        : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                  >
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
                      <path d={item.icon} />
                    </svg>

                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold leading-tight">
                        {item.label}
                      </span>
                      <span className="block text-xs leading-snug text-gray-500">
                        {item.hint}
                      </span>
                    </span>

                    {count > 0 && (
                      <span
                        className="shrink-0 rounded-full bg-green-600 px-2.5 py-0.5 text-sm font-bold text-white"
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

function TextSizeControl({
  size,
  onChange,
}: {
  size: TextSize;
  onChange: (size: TextSize) => void;
}) {
  const letterClass: Record<TextSize, string> = {
    normal: "text-sm",
    large: "text-lg",
    xlarge: "text-2xl",
  };

  return (
    <div className="mb-3">
      <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
        Text size
      </p>

      <div className="flex gap-2" role="group" aria-label="Text size">
        {TEXT_SIZES.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            aria-pressed={size === item.key}
            aria-label={item.label}
            title={item.label}
            className={`flex min-h-11 flex-1 items-center justify-center rounded-lg border font-bold transition ${
              letterClass[item.key]
            } ${
              size === item.key
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            A
          </button>
        ))}
      </div>
    </div>
  );
}

function Footer({
  email,
  actions,
  size,
  onSizeChange,
}: {
  email: string;
  actions: ReactNode;
  size: TextSize;
  onSizeChange: (size: TextSize) => void;
}) {
  return (
    <div className="border-t border-gray-200 bg-gray-50/70 p-4">
      <TextSizeControl size={size} onChange={onSizeChange} />

      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-gray-500">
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
  const [textSize, setTextSize] = useTextSize();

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

  const total =
    counts.websiteOrders +
    counts.teamOrders +
    counts.schoolRequests +
    counts.pendingCollections +
    counts.counterAttention;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 lg:flex">
      {/* Computer and tablet: fixed side menu */}
      <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="border-b border-gray-100 px-5 py-5">{brand}</div>

        <div className="flex-1 overflow-y-auto p-4">
          <NavLinks counts={counts} pathname={pathname} />
        </div>

        <Footer
          email={email}
          actions={actions}
          size={textSize}
          onSizeChange={setTextSize}
        />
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

            <Footer
          email={email}
          actions={actions}
          size={textSize}
          onSizeChange={setTextSize}
        />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-10">{children}</main>
    </div>
  );
}
