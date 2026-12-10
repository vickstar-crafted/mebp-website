import Link from "next/link";
import { notFound } from "next/navigation";
import { getReceipt } from "@/lib/services/receipts";
import ReceiptDocument from "@/components/receipts/ReceiptDocument";
import DraftEditor from "@/components/receipts/DraftEditor";
import PaymentsPanel from "@/components/receipts/PaymentsPanel";
import PrintButton from "@/components/receipts/PrintButton";
import { discardReceiptDraft } from "../actions";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .receipt-print, .receipt-print * { visibility: visible !important; }
  .receipt-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; border: 0; box-shadow: none; }
  @page { margin: 14mm; }
}`;

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getReceipt(id);
  if (!data) notFound();

  const { receipt, lines, payments, links, paid, balance } = data;
  const back =
    receipt.order_source === "website"
      ? `/admin/orders/${receipt.enquiry_id}`
      : `/admin/sales-orders/${receipt.sales_order_id}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      <div>
        <Link href={back} className="text-sm font-medium text-green-700 hover:underline">
          ← Back to order {receipt.order_reference}
        </Link>
        <h1 className="mt-3 text-3xl font-bold text-gray-900">
          {receipt.status === "draft" ? "Prepare receipt" : receipt.receipt_number}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          {receipt.school_name || receipt.customer_name}
          {receipt.status === "void" && " · Voided"}
        </p>
      </div>

      {receipt.status === "draft" ? (
        <>
          <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
            <DraftEditor
              receiptId={receipt.id}
              lines={lines}
              defaultDiscount={Number(receipt.default_discount_percent)}
              discountPercent={Number(receipt.discount_percent)}
              discountReason={receipt.discount_reason ?? ""}
              notes={receipt.notes ?? ""}
              roleLabel={receipt.recorded_by_role}
            />
          </section>

          <form action={discardReceiptDraft}>
            <input type="hidden" name="receiptId" value={receipt.id} />
            <button type="submit" className="text-sm font-medium text-red-700 hover:underline">
              Discard this draft
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="flex">
            <PrintButton />
          </div>
          <ReceiptDocument receipt={receipt} lines={lines} payments={payments} paid={paid} balance={balance} />
          {receipt.discount_reason && (
            <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Price or discount note (admin only): {receipt.discount_reason}
            </p>
          )}
          <PaymentsPanel
            receiptId={receipt.id}
            status={receipt.status}
            balance={balance}
            paid={paid}
            payments={payments}
            links={links}
            dueDate={receipt.payment_due_date}
          />
        </>
      )}
    </div>
  );
}
