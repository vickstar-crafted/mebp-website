
import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/portal-auth";
import LogoutButton from "@/components/LogoutButton";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, profile } = await requireStaff();

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white px-6 py-5">
        <h1 className="text-2xl font-bold text-green-700">
          MEBP Staff Portal
        </h1>

        <div className="mt-2 flex items-center justify-between gap-4">
          <p className="text-sm text-gray-600">
            {profile.full_name || user.email}
          </p>

          <LogoutButton />
        </div>

        <nav className="mt-4 flex flex-wrap gap-5 text-sm font-medium">
          <Link
            href="/staff"
            className="text-gray-700 transition hover:text-green-700"
          >
            Dashboard
          </Link>

          <Link
            href="/staff/school-registration"
            className="text-gray-700 transition hover:text-green-700"
          >
            School Registration
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-7xl p-6 md:p-10">
        {children}
      </main>
    </div>
  );
}
