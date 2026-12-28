"use client";

import { formatNaira } from "@/lib/company";
import { lagosDateTime } from "@/lib/clerk-desk/logic";
import type { CounterInvoice, OfficePrint } from "@/lib/clerk-desk/types";

/** The counter invoices made on this computer, and the end-of-day send. */
export default function TodayPanel({
  invoices,
  prints,
  online,
  sending,
  sendMessage,
  onSend,
  onOpen,
}: {
  invoices: CounterInvoice[];
  prints: OfficePrint[];
  online: boolean;
  sending: boolean;
  sendMessage: { kind: "ok" | "error"; text: string } | null;
  onSend: () => void;
  onOpen: (number: string) => void;
}) {
  const unsent = invoices.filter((i) => i.state === "unsent");
  const live = unsent.filter((i) => !i.voided);
  const cashTotal = live.reduce((sum, i) => sum + Math.round(i.total * 100), 0) / 100;
  const printsWaiting = prints.reduce((n, p) => n + p.count, 0);
  const nothing = unsent.length === 0 && printsWaiting === 0;
  const others = invoices.filter((i) => i.state !== "unsent").slice().reverse();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Today&apos;s invoices and sending</h2>
        <p className="mt-1 text-base text-gray-700">
          At the end of the day, connect to the internet and press the green button so the office can
          see everything you made.
        </p>
      </div>

      <div className="rounded-xl border border-gray-300 bg-white p-5">
        <p className="text-lg">
          <strong>{live.length}</strong> counter invoice{live.length === 1 ? "" : "s"} waiting to be sent
          {unsent.length !== live.length && ` (and ${unsent.length - live.length} cancelled)`}.
        </p>
        <p className="mt-1 text-lg">
          Total of these invoices: <strong>{formatNaira(cashTotal)}</strong>. This is the money you should
          hand over for them.
        </p>
        {printsWaiting > 0 && (
          <p className="mt-1 text-base text-gray-700">
            {printsWaiting} print{printsWaiting === 1 ? "" : "s"} of office invoices will also be reported.
          </p>
        )}

        <button
          type="button"
          onClick={onSend}
          disabled={sending || !online || nothing}
          className="mt-4 min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {sending ? "Sending..." : "Send to the office"}
        </button>
        {!online && <p className="mt-2 text-base text-amber-800">You are offline. Connect to the internet to send.</p>}
        {online && nothing && <p className="mt-2 text-base text-gray-600">Nothing is waiting to be sent.</p>}

        {sendMessage && (
          <p
            role="status"
            className={`mt-3 rounded-lg px-4 py-3 text-base ${
              sendMessage.kind === "ok" ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"
            }`}
          >
            {sendMessage.text}
          </p>
        )}
      </div>

      {unsent.length > 0 && (
        <section>
          <h3 className="mb-2 text-xl font-bold text-gray-900">Not sent yet</h3>
          <Rows rows={unsent} onOpen={onOpen} />
        </section>
      )}

      {others.length > 0 && (
        <section>
          <h3 className="mb-2 text-xl font-bold text-gray-900">Already handled</h3>
          <Rows rows={others} onOpen={onOpen} />
        </section>
      )}
    </div>
  );
}

function Rows({ rows, onOpen }: { rows: CounterInvoice[]; onOpen: (number: string) => void }) {
  return (
    <ul className="space-y-3">
      {rows.map((i) => (
        <li key={i.number}>
          <button
            type="button"
            onClick={() => onOpen(i.number)}
            className="block w-full rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm hover:border-green-700"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-lg font-bold text-gray-900">{i.customer_name}</p>
                <p className="break-all text-sm text-gray-600">
                  {i.number} · {lagosDateTime(i.created_at)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className="text-lg font-bold">{formatNaira(i.total)}</span>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${
                    i.voided
                      ? "bg-red-100 text-red-800"
                      : i.state === "refused"
                        ? "bg-red-100 text-red-800"
                        : i.state === "sent"
                          ? "bg-green-100 text-green-800"
                          : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {i.voided ? "Cancelled" : i.state === "refused" ? "Not accepted" : i.state === "sent" ? "Sent" : "Not sent"}
                </span>
              </div>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
