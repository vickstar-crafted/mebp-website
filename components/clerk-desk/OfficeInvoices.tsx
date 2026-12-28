"use client";

import { useMemo, useState } from "react";
import PrintPanel from "@/components/clerk-desk/PrintPanel";
import { formatNaira } from "@/lib/company";
import { bumpOfficePrint } from "@/lib/clerk-desk/db";
import { lagosDateTime } from "@/lib/clerk-desk/logic";
import type { StoredPack } from "@/lib/clerk-desk/types";

const PAGE = 25;

/** Invoices the office has issued, found and printed with no internet. */
export default function OfficeInvoices({
  pack,
  localPrints,
  nowIso,
  onChanged,
}: {
  pack: StoredPack;
  localPrints: Map<string, number>;
  nowIso: () => string;
  onChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pack.invoices;
    return pack.invoices.filter((i) =>
      [i.school_name, i.customer_name, i.invoice_number, i.order_reference]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [pack.invoices, query]);

  const open = openId ? pack.invoices.find((i) => i.id === openId) : null;

  if (open) {
    const prior = Number(open.print_count) + (localPrints.get(open.id) ?? 0);
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setOpenId(null)}
          className="min-h-12 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold hover:border-green-700"
        >
          ← Back to the list
        </button>
        <PrintPanel
          key={open.id}
          invoice={open}
          priorPrints={prior}
          onPrint={async () => {
            const local = await bumpOfficePrint(open.id, nowIso());
            onChanged();
            return { ok: true, count: Number(open.print_count) + local };
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Office invoices</h2>
        <p className="mt-1 text-base text-gray-700">
          Find the customer&apos;s invoice, open it and press Print. This works without internet.
        </p>
      </div>

      <label htmlFor="desk-search" className="sr-only">
        Search by school, customer or invoice number
      </label>
      <input
        id="desk-search"
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value.slice(0, 60));
          setShown(PAGE);
        }}
        placeholder="Search by school, customer or invoice number"
        className="min-h-14 w-full rounded-xl border border-gray-300 bg-white px-4 text-lg outline-none focus:border-green-700"
      />

      {matches.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center text-lg text-gray-600">
          {pack.invoices.length === 0
            ? "There are no office invoices on this computer yet. Connect to the internet and press “Get today's work”."
            : "No invoice matches your search."}
        </p>
      ) : (
        <ul className="space-y-3">
          {matches.slice(0, shown).map((row) => {
            const printed = Number(row.print_count) + (localPrints.get(row.id) ?? 0);
            return (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(row.id)}
                  className="block w-full rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm hover:border-green-700 sm:p-5"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-lg font-bold text-gray-900">
                        {row.school_name || row.customer_name || "—"}
                      </p>
                      <p className="text-sm text-gray-600">
                        {row.invoice_number} · {lagosDateTime(row.issued_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <span
                        className={`rounded-full px-3 py-1 text-sm font-semibold ${
                          row.kind === "cash" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {row.kind === "cash" ? "Cash sale" : "Credit"}
                      </span>
                      <span className="text-lg font-bold text-gray-900">{formatNaira(row.total)}</span>
                      <span className="text-sm text-gray-600">
                        {printed === 0 ? "Not printed" : `Printed ${printed}×`}
                      </span>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {matches.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold hover:border-green-700"
        >
          Show more
        </button>
      )}
    </div>
  );
}
