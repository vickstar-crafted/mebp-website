"use client";

import { usePathname } from "next/navigation";
import Footer from "@/components/Footer";

export default function SiteFooter() {
  const pathname = usePathname();

  // The public website footer belongs to the public pages only. The admin,
  // staff and agent portals and their sign-in pages have their own layouts.
  const portalPrefixes = ["/admin", "/staff", "/agent", "/clerk", "/auth"];

  if (portalPrefixes.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  return <Footer />;
}