"use client";

import { useEffect, useRef, useState } from "react";
import InvoiceDocument from "@/components/invoices/InvoiceDocument";
import type { ClerkInvoice } from "@/lib/services/clerk-invoices";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .invoice-print, .invoice-print * { visibility: visible !important; }
  .invoice-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; border: 0; }
  @page { margin: 12mm; }
}`;

export type PrintOutcome = { ok: true; count: number } | { ok: false; message: string };

/**
 * The invoice and its print button. Every print is counted first; the second
 * and later prints carry a DUPLICATE COPY stamp. This works with no internet.
 */
export default function PrintPanel({
  invoice,
  priorPrints,
  onPrint,
  autoPrint = false,
}: {
  invoice: ClerkInvoice;
  priorPrints: number;
  onPrint: () => Promise<PrintOutcome>;
  autoPrint?: boolean;
}) {
  const [prior, setPrior] = useState(priorPrints);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cleanup = useRef<(() => void) | null>(null);
  const started = useRef(false);

  useEffect(() => () => cleanup.current?.(), []);

  async function handlePrint() {
    setError("");
    setBusy(true);

    const result = await onPrint();
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
      return;
    }

    setPrior(result.count - 1);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const after = () => {
      setPrior(result.count);
      setBusy(false);
      window.removeEventListener("afterprint", after);
      cleanup.current = null;
    };
    window.addEventListener("afterprint", after);
    cleanup.current = () => window.removeEventListener("afterprint", after);
    window.print();
    setTimeout(() => setBusy(false), 4000);
  }

  useEffect(() => {
    if (autoPrint && !started.current) {
      started.current = true;
      void handlePrint();
    }
    // Runs once, when a freshly saved invoice opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          {busy ? "Preparing..." : prior === 0 ? "Print this invoice" : "Print again"}
        </button>
        <p className="text-base text-gray-700">
          {prior === 0
            ? "Not printed yet."
            : `Printed ${prior} time${prior === 1 ? "" : "s"}. A new print is marked DUPLICATE COPY.`}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base text-red-700">
          {error}
        </p>
      )}

      <InvoiceDocument invoice={invoice} duplicate={prior > 0} />
    </section>
  );
}
