import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center px-4 py-16 text-center">
      <Image
        src="/mebp-logo wide.jpeg"
        alt="Model Educational Book Publishers Limited"
        width={300}
        height={66}
        className="h-auto w-full max-w-[14rem] object-contain"
      />
      <p className="mt-8 text-sm font-semibold uppercase tracking-wider text-green-700">Error 404</p>
      <h1 className="mt-2 text-3xl font-bold text-gray-900">We can&apos;t find that page</h1>
      <p className="mt-3 max-w-md leading-7 text-gray-600">
        The page may have moved or the address may be wrong. You can browse our books or head back home.
      </p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
        <Link href="/" className="rounded-lg bg-green-700 px-6 py-3 text-sm font-semibold text-white hover:bg-green-800">
          Go to home page
        </Link>
        <Link href="/books" className="rounded-lg border border-gray-300 px-6 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Browse books
        </Link>
      </div>
    </main>
  );
}
