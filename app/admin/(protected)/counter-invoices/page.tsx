import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import CounterReviewForm from "@/components/admin/CounterReviewForm";
import { formatNaira } from "@/lib/company";
import {
  FLAG_TEXT,
  getCounterOverview,
  type CounterInvoiceRow,
} from "@/lib/services/admin-offline-invoices";

export const dynamic = "force-dynamic";

function when(value: string | null) {
  if (!value) return "—";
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

function dayLabel(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const STATUS: Record<string, { label: string; className: string }> = {
  used: { label: "Printed", className: "bg-green-100 text-green-800" },
  voided: { label: "Cancelled", className: "bg-gray-200 text-gray-800" },
  missing: { label: "Number missing", className: "bg-red-100 text-red-800" },
};

const REVIEW: Record<string, string> = {
  pending: "Not reviewed",
  accepted: "You accepted it",
  rejected: "You rejected it",
};

function InvoiceCard({ inv }: { inv: CounterInvoiceRow }) {
  const status = STATUS[inv.status] ?? { label: inv.status, className: "bg-gray-100 text-gray-800" };
  const discount = Number(inv.discount_amount ?? 0);

  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-bold text-gray-900">
            {inv.status === "missing" ? "No invoice reported" : inv.customer_name || "—"}
          </p>
          <p className="break-all text-sm text-gray-600">{inv.number}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${status.className}`}>
            {status.label}
          </span>
          {inv.status === "used" && (
            <span className="text-xl font-bold text-gray-900">{formatNaira(inv.total)}</span>
          )}
        </div>
      </div>

      <p className="mt-2 text-sm text-gray-600">
        {inv.clerk_name} · made {when(inv.printed_at_claimed)} · sent {when(inv.synced_at)}
        {inv.status === "used" && ` · printed ${inv.print_count}×`}
      </p>

      {inv.status === "voided" && inv.void_reason && (
        <p className="mt-2 text-sm text-gray-800">
          <span className="font-semibold">Why it was cancelled:</span> {inv.void_reason}
        </p>
      )}

      {inv.status === "used" && discount > 0 && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Discount {Number(inv.discount_percent)}% = {formatNaira(discount)} off{" "}
          {formatNaira(inv.subtotal)}.{" "}
          {inv.discount_reason ? `Reason given: ${inv.discount_reason}` : "No reason was written."}
        </p>
      )}

      {inv.flags.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-6 text-sm text-red-800">
          {inv.flags.map((f) => (
            <li key={f}>{FLAG_TEXT[f] ?? f}</li>
          ))}
        </ul>
      )}

      {inv.lines.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-green-700">
            Show the books ({inv.lines.length})
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[26rem] text-left text-sm">
              <thead className="text-gray-600">
                <tr>
                  <th className="py-1 pr-3 font-semibold">Book</th>
                  <th className="py-1 pr-3 text-right font-semibold">Qty</th>
                  <th className="py-1 pr-3 text-right font-semibold">Price</th>
                  <th className="py-1 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {inv.lines.map((l) => (
                  <tr key={l.position}>
                    <td className="py-1 pr-3">{l.title}</td>
                    <td className="py-1 pr-3 text-right">{l.quantity}</td>
                    <td className="py-1 pr-3 text-right">{formatNaira(l.unit_price)}</td>
                    <td className="py-1 text-right">{formatNaira(l.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {inv.review_status !== "pending" ? (
        <p className="mt-3 text-sm text-gray-700">
          <span className="font-semibold">{REVIEW[inv.review_status]}</span> on {when(inv.reviewed_at)}
          {inv.review_note ? `: ${inv.review_note}` : "."}
        </p>
      ) : (
        inv.needs_attention && <CounterReviewForm number={inv.number} />
      )}
    </li>
  );
}

export default async function CounterInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const params = await searchParams;
  const showAll = params.view === "all";
  const { invoices, lastSends, dayTotals, attention } = await getCounterOverview();
  const shown = showAll ? invoices : invoices.filter((i) => i.needs_attention);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Counter Invoices"
        description="Invoices your clerk made at the counter on the offline desk, sent to you at the end of the day."
      />

      <section className="rounded-xl border border-green-200 bg-green-50 p-5 text-base text-gray-800">
        <h2 className="text-lg font-bold text-green-900">How to check them each evening</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-6">
          <li>Look at “When he last sent” below. If it is old, he has not sent today&apos;s work.</li>
          <li>Under “Money to expect”, compare the total with the cash he hands you.</li>
          <li>Open each invoice that needs your decision, check it, and accept or reject it with a note.</li>
        </ol>
        <p className="mt-3 text-sm text-gray-700">
          Counter invoices do not create payments and do not change stock. Record the money and the stock
          yourself as usual. Software cannot see a sale that was never written down, so the cash check
          matters.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-gray-900">When he last sent</h2>
        {lastSends.length === 0 ? (
          <p className="rounded-xl border border-gray-200 bg-white px-5 py-6 text-base text-gray-600">
            Nothing has been sent from the offline desk yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Clerk</th>
                  <th className="px-4 py-3 font-semibold">Last sent</th>
                  <th className="px-4 py-3 font-semibold">That send</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lastSends.map((s) => (
                  <tr key={s.clerk_id}>
                    <td className="px-4 py-3 font-medium">{s.clerk_name}</td>
                    <td className="px-4 py-3">{when(s.synced_at)}</td>
                    <td className="px-4 py-3">
                      {s.invoices_count} invoice{s.invoices_count === 1 ? "" : "s"}
                      {s.voided_count > 0 && `, ${s.voided_count} cancelled`}
                      {s.flagged_count > 0 && `, ${s.flagged_count} flagged`}
                      {s.missing_count > 0 && `, ${s.missing_count} missing number${s.missing_count === 1 ? "" : "s"}`}
                      {s.rejected_count > 0 && `, ${s.rejected_count} refused`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-gray-900">Money to expect</h2>
        {dayTotals.length === 0 ? (
          <p className="rounded-xl border border-gray-200 bg-white px-5 py-6 text-base text-gray-600">
            No counter invoices yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Day</th>
                  <th className="px-4 py-3 font-semibold">Clerk</th>
                  <th className="px-4 py-3 text-right font-semibold">Invoices</th>
                  <th className="px-4 py-3 text-right font-semibold">Discounts given</th>
                  <th className="px-4 py-3 text-right font-semibold">Total to collect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {dayTotals.map((d) => (
                  <tr key={`${d.day}-${d.clerk_name}`}>
                    <td className="px-4 py-3">{dayLabel(d.day)}</td>
                    <td className="px-4 py-3">{d.clerk_name}</td>
                    <td className="px-4 py-3 text-right">
                      {d.invoices}
                      {d.cancelled > 0 && ` (+${d.cancelled} cancelled)`}
                    </td>
                    <td className="px-4 py-3 text-right">{formatNaira(d.discounts)}</td>
                    <td className="px-4 py-3 text-right text-base font-bold">{formatNaira(d.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-gray-600">
          The day comes from the time written on each invoice by the clerk&apos;s computer.
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-2 text-xl font-bold text-gray-900">Invoices</h2>
          <Link
            href="/admin/counter-invoices"
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              !showAll ? "bg-green-700 text-white" : "border border-gray-300 bg-white text-gray-800"
            }`}
          >
            Needs your decision ({attention})
          </Link>
          <Link
            href="/admin/counter-invoices?view=all"
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              showAll ? "bg-green-700 text-white" : "border border-gray-300 bg-white text-gray-800"
            }`}
          >
            Everything
          </Link>
        </div>

        {shown.length === 0 ? (
          <p className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center text-base text-gray-600">
            {showAll ? "No counter invoices yet." : "Nothing needs your decision. All is well."}
          </p>
        ) : (
          <ul className="space-y-3">
            {shown.map((inv) => (
              <InvoiceCard key={inv.number} inv={inv} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
