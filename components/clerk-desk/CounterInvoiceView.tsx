"use client";

import { useState } from "react";
import InvoiceDocument from "@/components/invoices/InvoiceDocument";
import PrintPanel from "@/components/clerk-desk/PrintPanel";
import { bumpCounterPrint, voidCounterInvoice } from "@/lib/clerk-desk/db";
import { toClerkInvoice } from "@/lib/clerk-desk/logic";
import type { CounterInvoice } from "@/lib/clerk-desk/types";

const LOCKED_MESSAGE =
  "This invoice can not be changed or printed now. It is being sent to the office. Press “Send to the office” again.";

/** One saved counter invoice: print it again, or cancel it (with a reason). Never edit it. */
export default function CounterInvoiceView({
  invoice,
  autoPrint,
  onChanged,
  onBack,
}: {
  invoice: CounterInvoice;
  autoPrint: boolean;
  onChanged: () => void;
  onBack: () => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const editable = invoice.state === "unsent" && !invoice.voided;
  const doc = toClerkInvoice(invoice);

  async function cancelInvoice() {
    if (reason.trim().length < 3) {
      setError("Write the reason for cancelling (at least 3 letters).");
      return;
    }
    setBusy(true);
    const ok = await voidCounterInvoice(invoice.number, reason);
    setBusy(false);
    if (!ok) {
      setError(LOCKED_MESSAGE);
      return;
    }
    onChanged();
  }

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="min-h-12 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold hover:border-green-700"
      >
        ← Back
      </button>

      {invoice.voided && (
        <p className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-lg font-bold text-red-800">
          CANCELLED — {invoice.void_reason}
        </p>
      )}
      {invoice.state === "sent" && !invoice.voided && (
        <p className="rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-base text-green-900">
          Sent to the office. It can no longer be printed here.
        </p>
      )}
      {invoice.state === "refused" && (
        <p className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-base text-red-800">
          The office did not accept this invoice: {invoice.refused_reason} Please tell the office.
        </p>
      )}

      {editable ? (
        <>
          <PrintPanel
            key={invoice.number}
            invoice={doc}
            priorPrints={invoice.print_count}
            autoPrint={autoPrint}
            onPrint={async () => {
              const count = await bumpCounterPrint(invoice.number);
              if (count === null) return { ok: false as const, message: LOCKED_MESSAGE };
              onChanged();
              return { ok: true as const, count };
            }}
          />

          <div className="rounded-xl border border-gray-300 bg-white p-4">
            {!cancelling ? (
              <button
                type="button"
                onClick={() => setCancelling(true)}
                className="min-h-12 rounded-xl border border-red-300 px-5 text-base font-semibold text-red-700 hover:bg-red-50"
              >
                Cancel this invoice
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-base text-gray-800">
                  Only cancel if the invoice is wrong or was never given to the customer. The office will
                  see the reason. Then make a new invoice.
                </p>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, 200))}
                  placeholder="Why is it being cancelled?"
                  className="min-h-14 w-full rounded-xl border border-gray-300 bg-white px-4 text-lg outline-none focus:border-red-600"
                />
                {error && (
                  <p role="alert" className="text-base text-red-700">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={cancelInvoice}
                    disabled={busy}
                    className="min-h-12 rounded-xl bg-red-700 px-5 text-base font-bold text-white hover:bg-red-800 disabled:opacity-60"
                  >
                    Yes, cancel it
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelling(false);
                      setError("");
                    }}
                    className="min-h-12 rounded-xl border border-gray-300 px-5 text-base font-semibold"
                  >
                    No, keep it
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Nothing here can be printed: the page prints blank. */}
          <style dangerouslySetInnerHTML={{ __html: "@media print { .desk-root { display: none !important; } }" }} />
          <InvoiceDocument invoice={doc} duplicate />
        </>
      )}
    </div>
  );
}
