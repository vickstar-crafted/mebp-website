"use client";

import { useEffect, useRef, useState } from "react";
import InvoiceDocument from "@/components/invoices/InvoiceDocument";
import type { ClerkInvoice } from "@/lib/services/clerk-invoices";
import { recordInvoicePrint } from "@/app/clerk/(protected)/invoices/[id]/actions";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .invoice-print, .invoice-print * { visibility: visible !important; }
  .invoice-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; border: 0; }
  @page { margin: 12mm; }
}`;

/**
 * The print button and the invoice. Every print is counted first. The second
 * and later prints carry a DUPLICATE COPY stamp.
 */
export default function InvoicePrintPanel({ invoice }: { invoice: ClerkInvoice }) {
  // Number of prints already made before the next one.
  const [priorPrints, setPriorPrints] = useState(invoice.print_count);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  async function handlePrint() {
    setError("");
    setBusy(true);

    const result = await recordInvoicePrint(invoice.id);
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
      return;
    }

    // Show the stamp (or not) for THIS print, then print.
    setPriorPrints(result.count - 1);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const after = () => {
      setPriorPrints(result.count);
      setBusy(false);
      window.removeEventListener("afterprint", after);
      cleanup.current = null;
    };
    window.addEventListener("afterprint", after);
    cleanup.current = () => window.removeEventListener("afterprint", after);
    window.print();
    // Some browsers do not fire afterprint; never leave the button stuck.
    setTimeout(() => setBusy(false), 4000);
  }

  return (
    <section className="space-y-5">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={handlePrint}
          disabled={busy}
          className="min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto"
        >
          {busy ? "Preparing..." : "Print this invoice"}
        </button>
        <p className="text-base text-gray-700">
          {priorPrints === 0
            ? "Not printed yet."
            : `Printed ${priorPrints} time${priorPrints === 1 ? "" : "s"}. A new print is marked DUPLICATE COPY.`}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base text-red-700">
          {error}
        </p>
      )}

      <InvoiceDocument invoice={invoice} duplicate={priorPrints > 0} />
    </section>
  );
}
