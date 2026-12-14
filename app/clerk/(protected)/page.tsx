import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { formatNaira } from "@/lib/company";
import {
  INVOICES_PER_PAGE,
  listClerkInvoices,
} from "@/lib/services/clerk-invoices";

export const dynamic = "force-dynamic";

function lagosDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default async function ClerkHomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 60);
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const { rows, total, page } = await listClerkInvoices(
    q,
    Number.isFinite(requestedPage) ? requestedPage : 1
  );
  const pages = Math.max(1, Math.ceil(total / INVOICES_PER_PAGE));
  const link = (p: number) =>
    `/clerk?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString()}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Find the customer's invoice, open it and press Print."
      />

      <form action="/clerk" method="get" className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="q" className="sr-only">
          Search by school, customer or invoice number
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={60}
          placeholder="Search by school, customer or invoice number"
          className="min-h-14 w-full rounded-xl border border-gray-300 bg-white px-4 text-lg outline-none focus:border-green-700"
        />
        <button
          type="submit"
          className="min-h-14 rounded-xl bg-green-700 px-8 text-lg font-bold text-white hover:bg-green-800"
        >
          Search
        </button>
      </form>

      {q && (
        <p className="text-base text-gray-700">
          {total} invoice{total === 1 ? "" : "s"} found for “{q}”.{" "}
          <Link href="/clerk" className="font-semibold text-green-700 underline">
            Show all
          </Link>
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center text-lg text-gray-600">
          {q ? "No invoice matches your search." : "There are no invoices to print yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/clerk/invoices/${row.id}`}
                className="block rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:border-green-700 sm:p-5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-gray-900">
                      {row.school_name || row.customer_name || "—"}
                    </p>
                    <p className="text-sm text-gray-600">
                      {row.invoice_number} · {lagosDate(row.issued_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span
                      className={`rounded-full px-3 py-1 text-sm font-semibold ${
                        row.kind === "cash"
                          ? "bg-green-100 text-green-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {row.kind === "cash" ? "Cash sale" : "Credit"}
                    </span>
                    <span className="text-lg font-bold text-gray-900">{formatNaira(row.total)}</span>
                    <span className="text-sm text-gray-600">
                      {row.print_count === 0
                        ? "Not printed"
                        : `Printed ${row.print_count}×`}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={link(page - 1)} className="min-h-12 rounded-xl border border-gray-300 bg-white px-5 py-3 text-base font-semibold">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-base text-gray-700">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={link(page + 1)} className="min-h-12 rounded-xl border border-gray-300 bg-white px-5 py-3 text-base font-semibold">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
