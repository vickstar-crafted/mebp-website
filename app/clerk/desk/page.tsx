import type { Metadata } from "next";
import DeskApp from "@/components/clerk-desk/DeskApp";

export const metadata: Metadata = {
  title: "Invoice Desk",
  manifest: "/clerk-desk.webmanifest",
  robots: { index: false, follow: false },
};

// This page holds no private information: all the work is kept on the
// clerk's own computer, and every request to the office checks the sign-in.
export default function ClerkDeskPage() {
  return <DeskApp />;
}
