import type { ReactNode } from "react";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/portal-auth";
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
  { label: "Home", href: "/staff", icon: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  {
    label: "My Orders",
    href: "/staff/orders",
    icon: "M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5",
    exclude: "/staff/orders/new",
  },
  {
    label: "New Order",
    href: "/staff/orders/new",
    icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 8v8M8 12h8",
    primary: true,
  },
  {
    label: "Add School",
    href: "/staff/school-registration",
    icon: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6",
  },
  { label: "Help", href: "/staff/help", icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17h.01" },
];

export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, profile } = await requireStaff();

  return (
    <PortalShell
      homeHref="/staff"
      navLabel="Staff navigation"
      name={profile.full_name || user.email || ""}
      nav={navigation}
      brand={<PortalBrand href="/staff" label="Staff Portal" />}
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
