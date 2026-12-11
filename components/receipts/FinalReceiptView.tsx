import Link from "next/link";
import FinalReceiptDocument from "@/components/receipts/FinalReceiptDocument";
import PrintButton from "@/components/receipts/PrintButton";
import type { FinalReceipt } from "@/lib/services/my-receipts";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .receipt-print, .receipt-print * { visibility: visible !important; }
  .receipt-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; border: 0; box-shadow: none; }
  .receipt-print + .receipt-print { page-break-before: always; }
  @page { margin: 14mm; }
}`;

export default function FinalReceiptView({
  receipts,
  backHref,
}: {
  receipts: FinalReceipt[];
  backHref: string;
}) {
  return (
    <section className="space-y-6">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <Link href={backHref} className="inline-block text-base font-medium text-green-700 hover:underline">
        ← Back to this order
      </Link>
      <div className="flex">
        <PrintButton />
      </div>
      {receipts.length > 1 && (
        <p className="rounded-lg bg-gray-50 px-4 py-3 text-base text-gray-700">
          This order was delivered in {receipts.length} parts, so it has {receipts.length} receipts.
        </p>
      )}
      {receipts.map((r) => (
        <FinalReceiptDocument key={r.receipt_number ?? r.order_reference} receipt={r} />
      ))}
    </section>
  );
}
