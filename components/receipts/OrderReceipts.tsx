import Link from "next/link";
import { formatNaira } from "@/lib/company";
import { getReceiptsForOrder } from "@/lib/services/receipts";
import { createReceiptDraft } from "@/app/admin/(protected)/receipts/actions";

export default async function OrderReceipts({
  source,
  orderId,
  error,
}: {
  source: "website" | "team";
  orderId: string;
  error?: string;
}) {
  const receipts = await getReceiptsForOrder(source, orderId);
  const hasDraft = receipts.some((r) => r.status === "draft");

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Receipts and payments</h2>
          <p className="mt-1 text-sm text-gray-600">
            Each receipt is one delivery. Supply the books in parts by issuing more than one.
          </p>
        </div>

        {!hasDraft && (
          <form action={createReceiptDraft}>
            <input type="hidden" name="source" value={source} />
            <input type="hidden" name="orderId" value={orderId} />
            <button type="submit"
              className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800">
              Prepare a receipt
            </button>
          </form>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      )}

      {receipts.length > 0 ? (
        <ul className="mt-4 divide-y divide-gray-100">
          {receipts.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/receipts/${r.id}`}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:bg-gray-50">
                <span className="font-medium text-gray-900">
                  {r.receipt_number ?? "Draft receipt"}
                </span>
                <span className="flex items-center gap-3">
                  {r.status !== "draft" && <span>{formatNaira(r.total)}</span>}
                  {r.status === "issued" && (
                    <span className={Number(r.total) - r.paid > 0 ? "text-red-700" : "text-green-700"}>
                      {Number(r.total) - r.paid > 0
                        ? `${formatNaira(Number(r.total) - r.paid)} owed`
                        : "Paid in full"}
                    </span>
                  )}
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    r.status === "issued" ? "bg-green-50 text-green-700"
                    : r.status === "void" ? "bg-gray-100 text-gray-500"
                    : "bg-amber-50 text-amber-700"}`}>
                    {r.status === "draft" ? "Draft" : r.status === "issued" ? "Issued" : "Void"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-gray-500">No receipts yet.</p>
      )}
    </section>
  );
}
