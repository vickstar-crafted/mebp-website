import Link from "next/link";
import { notFound } from "next/navigation";
import InvoicePrintPanel from "@/components/invoices/InvoicePrintPanel";
import { getClerkInvoice } from "@/lib/services/clerk-invoices";

export const dynamic = "force-dynamic";

export default async function ClerkInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const invoice = await getClerkInvoice(id);
  if (!invoice) notFound();

  return (
    <section className="space-y-5">
      <Link href="/clerk" className="inline-block text-base font-medium text-green-700 hover:underline">
        ← Back to all invoices
      </Link>
      <h1 className="sr-only">Invoice {invoice.invoice_number}</h1>
      <InvoicePrintPanel invoice={invoice} />
    </section>
  );
}
