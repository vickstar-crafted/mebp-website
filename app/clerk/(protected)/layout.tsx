import type { ReactNode } from "react";
import type { Metadata } from "next";
import { requireClerk } from "@/lib/portal-auth";
import LogoutButton from "@/components/LogoutButton";
import PortalBrand from "@/components/PortalBrand";
import PortalShell, {
  type PortalNavItem,
} from "@/components/portal/PortalShell";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

const navigation: PortalNavItem[] = [
  {
    label: "Invoices",
    href: "/clerk",
    icon: "M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5",
    primary: true,
  },
  {
    label: "Offline desk",
    href: "/clerk/desk",
    icon: "M4 6h16v10H4zM8 20h8M12 16v4M9 11l2 2 4-4",
  },
  {
    label: "Help",
    href: "/clerk/help",
    icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17h.01",
  },
];

export default async function ClerkLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, profile } = await requireClerk();

  return (
    <PortalShell
      homeHref="/clerk"
      navLabel="Invoice clerk navigation"
      name={profile.full_name || user.email || ""}
      nav={navigation}
      brand={<PortalBrand href="/clerk" label="Invoice Clerk" />}
      actions={
        <>
          <ThemeToggle />
          <LogoutButton />
        </>
      }
    >
      {children}
    </PortalShell>
  );
}
