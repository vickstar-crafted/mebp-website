import type { ReactNode } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminNavCounts } from "@/lib/services/admin-nav";
import AdminNav from "@/components/admin/AdminNav";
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
  const counts = await getAdminNavCounts();

  return (
    <AdminNav
      counts={counts}
      email={user.email ?? ""}
      brand={<PortalBrand href="/admin" label="Admin Portal" />}
      actions={
        <>
          <ThemeToggle />
          <LogoutButton />
        </>
      }
    >
      {children}
    </AdminNav>
  );
}
