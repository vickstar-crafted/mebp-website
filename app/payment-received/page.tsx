import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Payment received",
  robots: { index: false, follow: false },
};

export default function PaymentReceivedPage() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-2xl text-green-700">
        ✓
      </div>
      <h1 className="text-2xl font-bold text-gray-900">Thank you</h1>
      <p className="mt-3 leading-7 text-gray-600">
        Your payment is being confirmed. Model Educational Book Publishers will
        update your receipt shortly. If you have any questions, please contact us.
      </p>
      <Link
        href="/contact"
        className="mt-6 rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white hover:bg-green-800"
      >
        Contact us
      </Link>
    </main>
  );
}
