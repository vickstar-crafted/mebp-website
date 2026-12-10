import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAgent } from "@/lib/portal-auth";
import LogoutButton from "@/components/LogoutButton";
import PortalBrand from "@/components/PortalBrand";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

const navigation = [
  { label: "Dashboard", href: "/agent" },
  { label: "My Orders", href: "/agent/orders" },
  { label: "New Order", href: "/agent/orders/new" },

];

export default async function AgentLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, profile } = await requireAgent();

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 md:px-10 md:py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <PortalBrand href="/agent" label="Agent Portal" />
              <p className="mt-1 truncate text-sm text-gray-600">
                {profile.full_name || user.email}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <LogoutButton />
            </div>
          </div>

          <nav
            aria-label="Agent navigation"
            className="-mx-1 mt-4 flex flex-wrap gap-x-1 gap-y-1 text-sm font-medium"
          >
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-green-50 hover:text-green-700"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:px-10 md:py-10">
        {children}
      </main>
    </div>
  );
}
