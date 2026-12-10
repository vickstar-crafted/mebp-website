/* eslint-disable @next/next/no-img-element */
import { COMPANY, formatNaira } from "@/lib/company";
import type { PaymentRow, ReceiptLine, ReceiptRow } from "@/lib/services/receipts";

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
  paystack: "Paystack (online)",
  other: "Other",
};

type Props = {
  receipt: ReceiptRow;
  lines: ReceiptLine[];
  payments: PaymentRow[];
  paid: number;
  balance: number;
};

export default function ReceiptDocument({ receipt, lines, payments, paid, balance }: Props) {
  const isVoid = receipt.status === "void";
  const discount = Number(receipt.discount_amount);
  const live = payments.filter((p) => !p.reversed_at);

  return (
    <div className="receipt-print relative mx-auto w-full max-w-3xl rounded-xl border border-gray-200 bg-white p-5 text-gray-900 sm:p-8">
      {isVoid && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-12 text-7xl font-black tracking-widest text-red-600/20">VOID</span>
        </div>
      )}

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

      <div className="grid gap-4 py-5 text-sm sm:grid-cols-2">
        <div>
          <p className="font-semibold text-gray-500">Billed to</p>
          <p className="mt-1 font-medium">{receipt.school_name || receipt.customer_name || "—"}</p>
          {receipt.customer_name && receipt.school_name && <p>{receipt.customer_name}</p>}
          {receipt.phone && <p>{receipt.phone}</p>}
          {receipt.location && <p className="text-gray-600">{receipt.location}</p>}
        </div>
        {receipt.recorded_by_name && (
          <div className="sm:text-right">
            <p className="font-semibold text-gray-500">Served by</p>
            <p className="mt-1 font-medium">{receipt.recorded_by_name}</p>
            <p className="capitalize text-gray-600">{receipt.recorded_by_role}</p>
          </div>
        )}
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
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-gray-100">
                <td className="px-2 py-2">{l.title}</td>
                <td className="px-2 py-2 text-center">{l.quantity_supplied}</td>
                <td className="px-2 py-2 text-right">{formatNaira(l.unit_price)}</td>
                <td className="px-2 py-2 text-right">{formatNaira(l.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-600">Subtotal</span>
          <span>{formatNaira(receipt.subtotal)}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between">
            <span className="text-gray-600">Discount ({Number(receipt.discount_percent)}%)</span>
            <span>−{formatNaira(discount)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-gray-300 pt-2 text-base font-bold">
          <span>Total</span>
          <span>{formatNaira(receipt.total)}</span>
        </div>
        {!isVoid && (
          <>
            <div className="flex justify-between text-gray-600">
              <span>Paid</span>
              <span>{formatNaira(paid)}</span>
            </div>
            <div className={`flex justify-between font-semibold ${balance > 0 ? "text-red-700" : "text-green-700"}`}>
              <span>Balance</span>
              <span>{formatNaira(balance)}</span>
            </div>
          </>
        )}
      </div>

      {!isVoid && live.length > 0 && (
        <div className="mt-6 text-sm">
          <p className="font-semibold text-gray-500">Payments received</p>
          <ul className="mt-1 space-y-1">
            {live.map((p) => (
              <li key={p.id} className="flex justify-between gap-4">
                <span>
                  {new Date(p.received_at).toLocaleDateString("en-NG", {
                    timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
                  })}{" "}
                  · {METHOD[p.method] ?? p.method}
                  {p.reference ? ` (${p.reference})` : ""}
                </span>
                <span>{formatNaira(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {receipt.notes && <p className="mt-6 text-sm text-gray-600">Note: {receipt.notes}</p>}

      {isVoid && (
        <p className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          Voided {lagosDateTime(receipt.voided_at)}. Reason: {receipt.void_reason}
        </p>
      )}

      <p className="mt-8 border-t border-gray-200 pt-4 text-center text-xs text-gray-500">
        Thank you for choosing Model Educational Book Publishers.
      </p>
    </div>
  );
}
