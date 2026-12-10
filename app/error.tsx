"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-red-600">Something went wrong</p>
      <h1 className="mt-2 text-3xl font-bold text-gray-900">We hit a problem</h1>
      <p className="mt-3 max-w-md leading-7 text-gray-600">
        This page could not be loaded. Please try again. If it keeps happening, contact MEBP.
      </p>
      {error.digest && <p className="mt-2 text-xs text-gray-400">Reference: {error.digest}</p>}
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
        <button type="button" onClick={() => unstable_retry()}
          className="rounded-lg bg-green-700 px-6 py-3 text-sm font-semibold text-white hover:bg-green-800">
          Try again
        </button>
        <Link href="/" className="rounded-lg border border-gray-300 px-6 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Go to home page
        </Link>
      </div>
    </main>
  );
}
