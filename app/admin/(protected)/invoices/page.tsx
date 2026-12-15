import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { formatNaira } from "@/lib/company";
import {
  ADMIN_INVOICES_PER_PAGE,
  listAdminInvoices,
  listRecentPrints,
} from "@/lib/services/admin-invoices";

export const dynamic = "force-dynamic";

function when(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default async function AdminInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const requested = Number.parseInt(params.page ?? "1", 10);
  const [{ rows, total, page, q }, recent] = await Promise.all([
    listAdminInvoices(params.q ?? "", Number.isFinite(requested) ? requested : 1),
    listRecentPrints(30),
  ]);
  const pages = Math.max(1, Math.ceil(total / ADMIN_INVOICES_PER_PAGE));
  const link = (p: number) =>
    `/admin/invoices?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString()}`;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Invoices"
        description="Every invoice your clerk can print, and who printed what."
      />

      <section className="rounded-xl border border-green-200 bg-green-50 p-5 text-base text-gray-800">
        <h2 className="text-lg font-bold text-green-900">This is what your invoice clerk sees</h2>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li>An invoice appears here as soon as you issue a receipt for an order.</li>
          <li>Open any invoice to see it exactly as the clerk prints it.</li>
          <li>The clerk sees only the invoice. Payments, balances, reports and notes stay with you.</li>
          <li>Every print by the clerk is recorded below. A second print is stamped DUPLICATE COPY.</li>
        </ul>
        <p className="mt-3 text-sm text-gray-700">
          To add a clerk, go to Staff &amp; Agents and choose Invoice clerk on the invitation form.
        </p>
      </section>

      <form action="/admin/invoices" method="get" className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="q" className="sr-only">Search by school, customer or invoice number</label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={60}
          placeholder="Search by school, customer or invoice number"
          className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none focus:border-green-700"
        />
        <button type="submit" className="min-h-12 rounded-xl bg-green-700 px-8 text-base font-bold text-white hover:bg-green-800">
          Search
        </button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center text-base text-gray-600">
          {q ? "No invoice matches your search." : "No invoices yet. They appear when you issue a receipt."}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/admin/invoices/${row.id}`}
                className="block rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:border-green-700"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-gray-900">
                      {row.school_name || row.customer_name || "—"}
                    </p>
                    <p className="text-sm text-gray-600">
                      {row.invoice_number} · {when(row.issued_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span
                      className={`rounded-full px-3 py-1 text-sm font-semibold ${
                        row.kind === "cash" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {row.kind === "cash" ? "Cash sale" : "Credit"}
                    </span>
                    <span className="text-lg font-bold">{formatNaira(row.total)}</span>
                    <span className="text-sm text-gray-600">
                      {row.print_count === 0
                        ? "Not printed"
                        : `Printed ${row.print_count}× · last by ${row.last_printed_by ?? "unknown"}, ${when(row.last_printed_at)}`}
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
            <Link href={link(page - 1)} className="rounded-xl border border-gray-300 bg-white px-5 py-3 font-semibold">← Newer</Link>
          ) : <span />}
          <span className="text-base text-gray-700">Page {page} of {pages}</span>
          {page < pages ? (
            <Link href={link(page + 1)} className="rounded-xl border border-gray-300 bg-white px-5 py-3 font-semibold">Older →</Link>
          ) : <span />}
        </nav>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-gray-900">Recent prints</h2>
        {recent.length === 0 ? (
          <p className="rounded-xl border border-gray-200 bg-white px-5 py-6 text-base text-gray-600">
            Nothing has been printed by the clerk yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">When</th>
                  <th className="px-4 py-3 font-semibold">Printed by</th>
                  <th className="px-4 py-3 font-semibold">Invoice</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recent.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">{when(p.printed_at)}</td>
                    <td className="px-4 py-3">{p.printed_by_name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/invoices/${p.receipt_id}`} className="font-medium text-green-700 underline">
                        {p.invoice_number ?? "Open"}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{p.school_name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
