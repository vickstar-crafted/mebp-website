/* eslint-disable @next/next/no-img-element */
import { COMPANY, formatNaira } from "@/lib/company";
import type { FinalReceipt } from "@/lib/services/my-receipts";

function lagosDateTime(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-NG", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

const METHOD: Record<string, string> = {
  cash: "Cash",
  pos: "POS",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  paystack: "Online",
  other: "Other",
};

export default function FinalReceiptDocument({ receipt }: { receipt: FinalReceipt }) {
  const balance = Number(receipt.balance);

  return (
    <div className="receipt-print relative mx-auto w-full max-w-3xl rounded-xl border border-gray-200 bg-white p-5 text-gray-900 sm:p-8">
      <div className="flex flex-col gap-4 border-b border-gray-200 pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <img src={COMPANY.logo} alt={COMPANY.name} className="h-14 w-auto" />
          <p className="mt-3 text-base font-bold">{COMPANY.name}</p>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            {COMPANY.addressLines.join(", ")}
            <br />
            {COMPANY.phones.join(" · ")}
            <br />
            {COMPANY.email} · {COMPANY.website}
          </p>
        </div>

        <div className="sm:text-right">
          <p className="text-2xl font-bold tracking-wide text-green-800">RECEIPT</p>
          <p className="mt-1 text-sm font-semibold">{receipt.receipt_number}</p>
          <p className="text-sm text-gray-600">{lagosDateTime(receipt.issued_at)}</p>
          <p className="text-sm text-gray-600">Order {receipt.order_reference}</p>
        </div>
      </div>

      <div className="py-5 text-sm">
        <p className="font-semibold text-gray-500">Billed to</p>
        <p className="mt-1 font-medium">{receipt.school_name || receipt.customer_name || "—"}</p>
        {receipt.phone && <p>{receipt.phone}</p>}
        {receipt.location && <p className="text-gray-600">{receipt.location}</p>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="border-y border-gray-300 bg-gray-50 text-left">
              <th className="px-2 py-2 font-semibold">Description</th>
              <th className="px-2 py-2 text-center font-semibold">Qty supplied</th>
              <th className="px-2 py-2 text-right font-semibold">Unit price</th>
              <th className="px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {receipt.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td className="px-2 py-2">{l.title}</td>
                <td className="px-2 py-2 text-center">{l.quantity}</td>
                <td className="px-2 py-2 text-right">{formatNaira(l.unit_price)}</td>
                <td className="px-2 py-2 text-right">{formatNaira(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between border-t border-gray-300 pt-2 text-base font-bold">
          <span>Total</span>
          <span>{formatNaira(receipt.total)}</span>
        </div>
        <div className="flex justify-between text-gray-600">
          <span>Paid</span>
          <span>{formatNaira(receipt.paid)}</span>
        </div>
        <div className={`flex justify-between font-semibold ${balance > 0 ? "text-red-700" : "text-green-700"}`}>
          <span>Balance</span>
          <span>{balance > 0 ? formatNaira(balance) : "Paid in full"}</span>
        </div>
      </div>

      {receipt.payments.length > 0 && (
        <div className="mt-6 text-sm">
          <p className="font-semibold text-gray-500">Payments received</p>
          <ul className="mt-1 space-y-1">
            {receipt.payments.map((p, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span>
                  {new Date(p.date).toLocaleDateString("en-NG", {
                    timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
                  })}{" "}
                  · {METHOD[p.method] ?? p.method}
                </span>
                <span>{formatNaira(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-8 border-t border-gray-200 pt-4 text-center text-xs text-gray-500">
        Thank you for choosing Model Educational Book Publishers.
      </p>
    </div>
  );
}
