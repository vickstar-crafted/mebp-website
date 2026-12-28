"use client";

import { useMemo, useRef, useState } from "react";
import { formatNaira } from "@/lib/company";
import { createCounterInvoice } from "@/lib/clerk-desk/db";
import { computeTotals, parsePercent, parseQuantity } from "@/lib/clerk-desk/money";
import type { CounterLine, StoredPack } from "@/lib/clerk-desk/types";

type DraftLine = { book_id: number; title: string; unit_price: number; qty: string };

const MAX_LINES = 40;

const inputClass =
  "min-h-14 w-full rounded-xl border border-gray-300 bg-white px-4 text-lg outline-none focus:border-green-700";

/**
 * A counter invoice. The clerk types the customer, picks books from the
 * office list, types quantities and (if allowed) a discount. Prices and
 * totals are never typed. After "Print" nothing can be changed.
 */
export default function NewInvoice({
  pack,
  nowIso,
  onSaved,
}: {
  pack: StoredPack;
  nowIso: () => string;
  onSaved: (number: string) => void;
}) {
  const [step, setStep] = useState<"edit" | "check">("edit");
  const [customer, setCustomer] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [search, setSearch] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const qtyRefs = useRef<Map<number, HTMLInputElement>>(new Map());

  const cap = pack.max_discount_percent;
  const percent = parsePercent(discountText);

  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 1) return [];
    const taken = new Set(lines.map((l) => l.book_id));
    return pack.books
      .filter((b) => !taken.has(b.id) && b.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [search, pack.books, lines]);

  const parsedLines = lines.map((l) => ({ ...l, quantity: parseQuantity(l.qty) }));
  const allQtyOk = parsedLines.length > 0 && parsedLines.every((l) => l.quantity !== null);
  const totals = useMemo(() => {
    const ok = lines
      .map((l) => ({ quantity: parseQuantity(l.qty), unit_price: l.unit_price }))
      .filter((l): l is { quantity: number; unit_price: number } => l.quantity !== null);
    return computeTotals(ok, percent ?? 0);
  }, [lines, percent]);

  const problems: string[] = [];
  if (customer.trim().length < 2) problems.push("Type the customer's name.");
  if (lines.length === 0) problems.push("Add at least one book.");
  else if (!allQtyOk) problems.push("Type a quantity (a whole number) for every book.");
  if (percent === null) problems.push("The discount must be a number such as 5 or 7.5.");
  else if (percent > cap) problems.push(`The most you may give is ${cap}%. For more, ask the office.`);
  else if (percent > 0 && reason.trim().length < 3) problems.push("Write the reason for the discount.");

  function addBook(id: number) {
    const book = pack.books.find((b) => b.id === id);
    if (!book || lines.length >= MAX_LINES) return;
    setLines((current) => [
      ...current,
      { book_id: book.id, title: book.title, unit_price: book.price, qty: "" },
    ]);
    setSearch("");
    setTimeout(() => qtyRefs.current.get(book.id)?.focus(), 50);
  }

  async function confirmAndPrint() {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    const finalLines: CounterLine[] = parsedLines.map((l) => ({
      book_id: l.book_id,
      title: l.title,
      quantity: l.quantity as number,
      unit_price: l.unit_price,
    }));
    const result = await createCounterInvoice(
      {
        customer_name: customer,
        lines: finalLines,
        discount_percent: percent ?? 0,
        discount_reason: reason,
      },
      nowIso()
    );
    if (!result.ok) {
      setSaveError(result.message);
      setSaving(false);
      return;
    }
    onSaved(result.invoice.number);
  }

  if (pack.numbers.length === 0) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-5 text-lg text-amber-900">
        <p className="font-bold">No invoice numbers on this computer.</p>
        <p>
          {pack.blocked_reason ??
            "Connect to the internet, press “Send to the office”, then “Get today's work”."}
        </p>
      </div>
    );
  }

  if (step === "check") {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Check before you print</h2>
          <p className="mt-1 text-lg text-gray-800">
            Read everything carefully. <strong>After you press Print, nothing can be changed</strong> —
            not the books, the quantities or the discount. If it is wrong, go back now.
          </p>
        </div>

        <div className="rounded-xl border-2 border-gray-300 bg-white p-4 sm:p-6">
          <p className="text-lg">
            <span className="font-semibold">Customer:</span> {customer.trim()}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[28rem] border-collapse text-base">
              <thead>
                <tr className="bg-green-50 text-left">
                  <th className="border border-gray-300 px-2 py-2">Book</th>
                  <th className="border border-gray-300 px-2 py-2 text-right">Qty</th>
                  <th className="border border-gray-300 px-2 py-2 text-right">Price</th>
                  <th className="border border-gray-300 px-2 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {parsedLines.map((l) => (
                  <tr key={l.book_id}>
                    <td className="border border-gray-300 px-2 py-2">{l.title}</td>
                    <td className="border border-gray-300 px-2 py-2 text-right text-lg font-bold">
                      {l.quantity}
                    </td>
                    <td className="border border-gray-300 px-2 py-2 text-right">{formatNaira(l.unit_price)}</td>
                    <td className="border border-gray-300 px-2 py-2 text-right">
                      {formatNaira(((l.quantity as number) * Math.round(l.unit_price * 100)) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ml-auto mt-4 w-full max-w-sm space-y-1 text-lg">
            <div className="flex justify-between">
              <span>Sub total</span>
              <span>{formatNaira(totals.subtotal)}</span>
            </div>
            {(percent ?? 0) > 0 && (
              <>
                <div className="flex justify-between">
                  <span>Discount ({percent}%)</span>
                  <span>-{formatNaira(totals.discount_amount)}</span>
                </div>
                <p className="text-sm text-gray-600">Reason: {reason.trim()}</p>
              </>
            )}
            <div className="flex justify-between border-t border-gray-300 pt-2 text-2xl font-extrabold">
              <span>Total to collect</span>
              <span>{formatNaira(totals.total)}</span>
            </div>
          </div>
        </div>

        {saveError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base text-red-700">
            {saveError}
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => setStep("edit")}
            disabled={saving}
            className="min-h-14 rounded-xl border-2 border-gray-400 bg-white px-6 text-lg font-bold text-gray-900 hover:border-green-700 disabled:opacity-60"
          >
            ← Go back and change
          </button>
          <button
            type="button"
            onClick={confirmAndPrint}
            disabled={saving}
            className="min-h-14 flex-1 rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:opacity-60"
          >
            {saving ? "Saving..." : "It is correct — Print this invoice"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">New counter invoice</h2>
        <p className="mt-1 text-base text-gray-700">
          Type the customer, pick the books and type how many. Prices and totals fill in by themselves.
        </p>
      </div>

      <div>
        <label htmlFor="cust" className="mb-1 block text-lg font-semibold">
          1. Customer&apos;s name
        </label>
        <input
          id="cust"
          value={customer}
          onChange={(e) => setCustomer(e.target.value.slice(0, 120))}
          autoComplete="off"
          className={inputClass}
          placeholder="Name of the customer or school"
        />
      </div>

      <div className="space-y-3">
        <label htmlFor="book-search" className="block text-lg font-semibold">
          2. Add books
        </label>
        <input
          id="book-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value.slice(0, 60))}
          autoComplete="off"
          className={inputClass}
          placeholder="Start typing the book's title"
        />
        {search.trim() && found.length === 0 && (
          <p className="text-base text-gray-600">No book found with that name (or it is already added).</p>
        )}
        {found.length > 0 && (
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-300 bg-white">
            {found.map((book) => (
              <li key={book.id}>
                <button
                  type="button"
                  onClick={() => addBook(book.id)}
                  className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left text-lg hover:bg-green-50"
                >
                  <span>{book.title}</span>
                  <span className="shrink-0 font-semibold text-gray-700">{formatNaira(book.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="space-y-3">
          {lines.map((line, index) => {
            const q = parseQuantity(line.qty);
            return (
              <li key={line.book_id} className="rounded-xl border border-gray-300 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-lg font-bold text-gray-900">
                    {index + 1}. {line.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => setLines((c) => c.filter((l) => l.book_id !== line.book_id))}
                    className="min-h-10 shrink-0 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                  >
                    Remove
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-4">
                  <div>
                    <label htmlFor={`q-${line.book_id}`} className="mb-1 block text-base font-semibold">
                      How many?
                    </label>
                    <input
                      id={`q-${line.book_id}`}
                      ref={(el) => {
                        if (el) qtyRefs.current.set(line.book_id, el);
                        else qtyRefs.current.delete(line.book_id);
                      }}
                      inputMode="numeric"
                      value={line.qty}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 5);
                        setLines((c) => c.map((l) => (l.book_id === line.book_id ? { ...l, qty: v } : l)));
                      }}
                      className="min-h-14 w-32 rounded-xl border border-gray-300 bg-white px-4 text-xl font-bold outline-none focus:border-green-700"
                      placeholder="0"
                    />
                  </div>
                  <p className="pb-3 text-base text-gray-700">
                    {formatNaira(line.unit_price)} each
                    {q !== null && (
                      <>
                        {" "}
                        = <strong>{formatNaira((q * Math.round(line.unit_price * 100)) / 100)}</strong>
                      </>
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-3">
        <label htmlFor="disc" className="block text-lg font-semibold">
          3. Discount (only if the office allows it)
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="disc"
            inputMode="decimal"
            value={discountText}
            onChange={(e) => setDiscountText(e.target.value.slice(0, 6))}
            className="min-h-14 w-32 rounded-xl border border-gray-300 bg-white px-4 text-xl font-bold outline-none focus:border-green-700"
            placeholder="0"
          />
          <span className="text-lg font-semibold">%</span>
          <span className="text-base text-gray-600">Leave empty for no discount. Highest allowed: {cap}%.</span>
        </div>
        {percent !== null && percent > 0 && (
          <div>
            <label htmlFor="disc-reason" className="mb-1 block text-base font-semibold">
              Why is the discount given?
            </label>
            <input
              id="disc-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 120))}
              autoComplete="off"
              className={inputClass}
              placeholder="For example: regular customer"
            />
          </div>
        )}
      </div>

      <div className="rounded-xl bg-green-50 p-4 text-lg">
        <div className="flex justify-between">
          <span>Sub total</span>
          <span>{formatNaira(totals.subtotal)}</span>
        </div>
        {(percent ?? 0) > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{formatNaira(totals.discount_amount)}</span>
          </div>
        )}
        <div className="flex justify-between text-2xl font-extrabold">
          <span>Total</span>
          <span>{formatNaira(totals.total)}</span>
        </div>
      </div>

      {problems.length > 0 && (
        <ul className="list-disc space-y-1 pl-6 text-base text-amber-900">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setStep("check")}
        disabled={problems.length > 0}
        className="min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Check before you print →
      </button>
    </div>
  );
}
