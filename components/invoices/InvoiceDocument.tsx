/* eslint-disable @next/next/no-img-element */
import { COMPANY, formatNaira } from "@/lib/company";
import { amountInWords } from "@/lib/amount-in-words";
import type { ClerkInvoice } from "@/lib/services/clerk-invoices";

function lagosDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function dueDate(value: string) {
  // A plain date (no time) such as 2026-12-25.
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/**
 * The printed invoice, laid out like MEBP's paper cash sales invoice.
 * `duplicate` stamps a reprint so it cannot pass for the original.
 */
export default function InvoiceDocument({
  invoice,
  duplicate,
}: {
  invoice: ClerkInvoice;
  duplicate: boolean;
}) {
  const discount = Number(invoice.discount_amount);
  const percent = Number(invoice.discount_percent);
  const title = invoice.kind === "cash" ? "CASH SALES INVOICE" : "CREDIT INVOICE";
  const customer = invoice.school_name || invoice.customer_name || "";

  return (
    <div className="invoice-print relative mx-auto w-full max-w-3xl border border-gray-300 bg-white p-5 text-gray-900 sm:p-8">
      {duplicate && (
        <p className="absolute right-4 top-4 rotate-[-6deg] rounded border-2 border-red-600 px-3 py-1 text-sm font-bold tracking-widest text-red-600">
          DUPLICATE COPY
        </p>
      )}

      <div className="flex flex-col items-center gap-2 border-b-2 border-green-700 pb-4 text-center">
        <img src={COMPANY.logo} alt={COMPANY.name} className="h-14 w-auto" />
        <p className="text-lg font-bold uppercase tracking-wide">{COMPANY.name}</p>
        <p className="text-xs leading-5 text-gray-600">
          Address: {COMPANY.addressLines.join(", ")}
          <br />
          Tel: {COMPANY.phones.join(", ")}
          <br />
          Email: {COMPANY.email} · {COMPANY.website}
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="inline-block border-2 border-gray-900 px-4 py-1 text-lg font-extrabold tracking-wide">
          {title}
        </p>
        <div className="text-sm sm:text-right">
          <p>
            <span className="font-semibold">Invoice No.:</span> {invoice.invoice_number}
          </p>
          <p>
            <span className="font-semibold">Date:</span> {lagosDate(invoice.issued_at)}
          </p>
          <p className="text-xs text-gray-600">Order ref: {invoice.order_reference}</p>
        </div>
      </div>

      <div className="mt-4 rounded border border-gray-300 p-3 text-sm">
        <p>
          <span className="font-semibold">Sales to:</span> {customer || "—"}
        </p>
        {invoice.phone && (
          <p>
            <span className="font-semibold">Phone:</span> {invoice.phone}
          </p>
        )}
        {invoice.location && (
          <p>
            <span className="font-semibold">Location:</span> {invoice.location}
          </p>
        )}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <thead>
            <tr className="bg-green-50 text-left">
              <th className="border border-gray-300 px-2 py-2 w-12">S/No</th>
              <th className="border border-gray-300 px-2 py-2">Description / Titles</th>
              <th className="border border-gray-300 px-2 py-2 text-right">Qty supplied</th>
              <th className="border border-gray-300 px-2 py-2 text-right">Unit price (₦)</th>
              <th className="border border-gray-300 px-2 py-2 text-right">Amount (₦)</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={`${line.title}-${index}`}>
                <td className="border border-gray-300 px-2 py-2">{index + 1}</td>
                <td className="border border-gray-300 px-2 py-2">{line.title}</td>
                <td className="border border-gray-300 px-2 py-2 text-right">{line.quantity}</td>
                <td className="border border-gray-300 px-2 py-2 text-right">
                  {Number(line.unit_price).toLocaleString("en-NG", { minimumFractionDigits: 2 })}
                </td>
                <td className="border border-gray-300 px-2 py-2 text-right">
                  {Number(line.amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 ml-auto w-full max-w-xs text-sm">
        <div className="flex justify-between border-b border-gray-200 py-1">
          <span className="font-semibold">Sub total</span>
          <span>{formatNaira(invoice.subtotal)}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span className="font-semibold">Less discount ({percent}%)</span>
            <span>-{formatNaira(discount)}</span>
          </div>
        )}
        <div className="flex justify-between py-1 text-base font-bold">
          <span>Total payable</span>
          <span>{formatNaira(invoice.total)}</span>
        </div>
      </div>

      <p className="mt-3 text-sm">
        <span className="font-semibold">Amount in words:</span> {amountInWords(invoice.total)}
      </p>

      {invoice.kind === "credit" && (
        <p className="mt-2 text-sm font-semibold">
          {invoice.due_date
            ? `Payment due: ${dueDate(invoice.due_date)}`
            : "This is a credit sale. Payment is due as agreed with the office."}
        </p>
      )}

      <div className="mt-10 grid grid-cols-1 gap-8 text-xs text-gray-700 sm:grid-cols-3">
        {["Supplied by", "Checked & received by (name and signature)", "Approved by / Signature & stamp"].map(
          (label) => (
            <div key={label}>
              <div className="h-10 border-b border-gray-500" />
              <p className="mt-1">{label}</p>
            </div>
          )
        )}
      </div>

      <p className="mt-6 text-center text-xs text-gray-500">
        Thank you for choosing Model Educational Book Publishers.
      </p>
    </div>
  );
}
