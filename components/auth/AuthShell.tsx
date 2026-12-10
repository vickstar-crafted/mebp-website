import Image from "next/image";
import type { ReactNode } from "react";
import ThemeToggle from "@/components/ThemeToggle";

export default function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 sm:px-6">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-6 py-8 text-center sm:px-8">
          <Image
            src="/mebp-logo wide.jpeg"
            alt="Model Educational Book Publishers Limited"
            width={300}
            height={66}
            priority
            className="mx-auto h-auto w-full max-w-[15rem] object-contain"
          />
        </div>
        <div className="px-6 py-8 sm:px-8">
          <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  );
}
