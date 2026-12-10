
import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import LogoutButton from "@/components/LogoutButton";
import PortalBrand from "@/components/PortalBrand";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user } = await requireAdmin();

  const navigation = [
    { label: "Dashboard", href: "/admin" },
    { label: "Orders", href: "/admin/orders" },
    { label: "Staff & Agent Orders", href: "/admin/sales-orders" },
    { label: "User Management", href: "/admin/users" },
    { label: "Books", href: "/admin/books" },
    { label: "Schools", href: "/admin/schools" },
    { label: "Agent Schools", href: "/admin/agent-schools" },
    { label: "Analytics", href: "/admin/analytics" },
    { label: "Reports", href: "/admin/reports" },
    { label: "Discounts", href: "/admin/discounts" },
    { label: "Audit Log", href: "/admin/audit" },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-gray-50 text-gray-900 lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-gray-200 bg-white lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
        <div className="border-b border-gray-100 px-5 py-5">
          <PortalBrand href="/admin" label="Admin Portal" large />
          <p className="mt-1 text-xs text-gray-500">
            Order Management System
          </p>
        </div>

        <nav
          aria-label="Admin navigation"
          className="flex gap-2 overflow-x-auto p-3 lg:flex-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:p-4"
        >
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-green-50 hover:text-green-700"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-gray-200 bg-gray-50/70 p-4 lg:mt-auto">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
            Signed in as
          </p>

          <div className="flex min-w-0 items-center justify-between gap-3">
            <p
              className="min-w-0 truncate text-sm font-medium text-gray-700"
              title={user.email ?? ""}
            >
              {user.email}
            </p>

            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <LogoutButton />
            </div>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-10">
        {children}
      </main>
    </div>
  );
}
