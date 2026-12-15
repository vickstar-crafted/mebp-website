import Link from "next/link";
import { notFound } from "next/navigation";
import InvoiceDocument from "@/components/invoices/InvoiceDocument";
import PrintButton from "@/components/receipts/PrintButton";
import { getAdminInvoice } from "@/lib/services/admin-invoices";

export const dynamic = "force-dynamic";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .invoice-print, .invoice-print * { visibility: visible !important; }
  .invoice-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; border: 0; }
  @page { margin: 12mm; }
}`;

function when(value: string) {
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

export default async function AdminInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const found = await getAdminInvoice(id);
  if (!found) notFound();
  const { invoice, prints } = found;

  return (
    <section className="space-y-5">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <Link href="/admin/invoices" className="inline-block text-base font-medium text-green-700 hover:underline">
        ← Back to invoices
      </Link>

      <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-base text-green-900">
        This is exactly how the invoice looks to your clerk, and what the clerk prints. Printing it
        here is not counted.
      </p>

      <div className="flex">
        <PrintButton />
      </div>

      <InvoiceDocument invoice={invoice} duplicate={false} />

      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-bold text-gray-900">Print history</h2>
        {prints.length === 0 ? (
          <p className="mt-2 text-base text-gray-600">The clerk has not printed this invoice yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-base text-gray-800">
            {prints.map((p, index) => (
              <li key={p.id}>
                {prints.length - index}. {when(p.printed_at)} by {p.printed_by_name ?? "unknown"}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
