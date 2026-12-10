import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import { formatNaira } from "@/lib/company";
import { getReportData, parseReportFilters } from "@/lib/services/reports";

const METHOD: Record<string, string> = {
  cash: "Cash", pos: "POS", bank_transfer: "Bank transfer", cheque: "Cheque", paystack: "Paystack (online)", other: "Other",
};
const ROLE: Record<string, string> = { staff: "Staff", agent: "Agent", website: "Website" };

const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full min-w-[28rem] text-left text-sm">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-3 font-medium ${i > 0 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-3 ${j > 0 ? "text-right" : "font-medium text-gray-900"}`}>{c}</td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={head.length} className="px-4 py-8 text-center text-gray-500">{empty}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filters = parseReportFilters(await searchParams);
  const data = await getReportData(filters);
  const q = `from=${filters.from}&to=${filters.to}&view=${filters.view}`;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reports"
        description="Money figures come from issued receipts. Voided receipts are left out."
      />

      <form className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">From</span>
          <input type="date" name="from" defaultValue={filters.from} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">To</span>
          <input type="date" name="to" defaultValue={filters.to} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Group by</span>
          <select name="view" defaultValue={filters.view} className={field}>
            <option value="day">Day</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </label>
        <button type="submit" className="self-end rounded-lg bg-green-700 px-4 py-3 text-sm font-semibold text-white hover:bg-green-800 sm:py-2">
          Show report
        </button>
      </form>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard label="Revenue" value={formatNaira(data.totals.revenue)} hint={`${data.totals.receipts} receipts`} />
        <StatCard label="Discounts given" value={formatNaira(data.totals.discount)} hint={`Before discount ${formatNaira(data.totals.subtotal)}`} />
        <StatCard label="Collected" value={formatNaira(data.totals.collected)} />
        <StatCard label="Still owed" value={formatNaira(data.totals.outstanding)} hint="On these receipts" />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">By {filters.view}</h2>
          <Link href={`/admin/reports/export?kind=periods&${q}`} className="text-sm font-medium text-green-700 hover:underline">Download CSV</Link>
        </div>
        <Table
          head={["Period", "Receipts", "Revenue", "Discounts", "Collected"]}
          empty="No receipts in this period."
          rows={data.periods.map((p) => [p.label, p.receipts, formatNaira(p.revenue), formatNaira(p.discount), formatNaira(p.collected)])}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">By staff, agent and website</h2>
          <Link href={`/admin/reports/export?kind=people&${q}`} className="text-sm font-medium text-green-700 hover:underline">Download CSV</Link>
        </div>
        <Table
          head={["Name", "Role", "Receipts", "Revenue", "Discounts"]}
          empty="No receipts in this period."
          rows={data.byPerson.map((p) => [p.name, ROLE[p.role] ?? p.role, p.receipts, formatNaira(p.revenue), formatNaira(p.discount)])}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">By school or customer</h2>
          <Link href={`/admin/reports/export?kind=schools&${q}`} className="text-sm font-medium text-green-700 hover:underline">Download CSV</Link>
        </div>
        <Table
          head={["School / customer", "Receipts", "Revenue"]}
          empty="No receipts in this period."
          rows={data.bySchool.slice(0, 25).map((s) => [s.name, s.receipts, formatNaira(s.revenue)])}
        />
        {data.bySchool.length > 25 && <p className="text-xs text-gray-500">Top 25 shown. The CSV has all {data.bySchool.length}.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Money received in this period, by method</h2>
        <Table
          head={["Method", "Payments", "Amount"]}
          empty="No payments recorded in this period."
          rows={data.byMethod.map((m) => [METHOD[m.method] ?? m.method, m.count, formatNaira(m.amount)])}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Receipts in this period</h2>
          <Link href={`/admin/reports/export?kind=receipts&${q}`} className="text-sm font-medium text-green-700 hover:underline">Download CSV</Link>
        </div>
        <Table
          head={["Receipt", "Customer", "Total", "Paid"]}
          empty="No receipts in this period."
          rows={data.receiptRows.slice(-25).reverse().map((r) => [
            r.receipt_number, r.school_name || r.customer_name || "—", formatNaira(r.total), formatNaira(r.paid),
          ])}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Inventory</h2>
          <Link href={`/admin/reports/export?kind=inventory&${q}`} className="text-sm font-medium text-green-700 hover:underline">Download CSV</Link>
        </div>
        <p className="text-sm text-gray-600">{data.uncounted} books have not been counted yet.</p>
        <Table
          head={["Low-stock book", "Left", "Warning at"]}
          empty="No counted books are running low."
          rows={data.lowStock.map((b) => [b.title, b.quantity, b.threshold])}
        />
      </section>
    </div>
  );
}
