"use client";

import { useActionState, useMemo, useState } from "react";
import {
  issueReceipt,
  saveReceiptDraft,
  type ReceiptActionState,
} from "@/app/admin/(protected)/receipts/actions";
import { formatNaira } from "@/lib/company";
import type { ReceiptLine } from "@/lib/services/receipts";

type Props = {
  receiptId: string;
  lines: ReceiptLine[];
  defaultDiscount: number;
  discountPercent: number;
  discountReason: string;
  notes: string;
  roleLabel: string;
};

const initial: ReceiptActionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export default function DraftEditor({
  receiptId, lines, defaultDiscount, discountPercent, discountReason, notes, roleLabel,
}: Props) {
  const [saveState, saveAction, saving] = useActionState(saveReceiptDraft, initial);
  const [issueState, issueAction, issuing] = useActionState(issueReceipt, initial);

  const [qty, setQty] = useState(lines.map((l) => String(l.quantity_supplied)));
  const [price, setPrice] = useState(lines.map((l) => String(Number(l.unit_price) || "")));
  const [pct, setPct] = useState(String(discountPercent));

  const totals = useMemo(() => {
    const subtotal = lines.reduce(
      (s, _l, i) => s + (Number(qty[i]) || 0) * (Number(price[i]) || 0), 0);
    const discount = Math.round(subtotal * (Number(pct) || 0)) / 100;
    return { subtotal, discount, total: subtotal - discount };
  }, [lines, qty, price, pct]);

  const priceChanged = lines.some(
    (l, i) => (Number(qty[i]) || 0) > 0 &&
      (l.standard_price === null || Number(price[i]) !== Number(l.standard_price))
  );
  const needsReason = priceChanged || Number(pct) !== defaultDiscount;
  const missingPrice = lines.some((l) => l.standard_price === null);

  return (
    <div className="space-y-5">
      {missingPrice && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Some books have no standard price yet. Type the price below (you will be asked
          for a reason), or set standard prices on the Books page first.
        </p>
      )}

      <form action={saveAction} className="space-y-5">
        <input type="hidden" name="receiptId" value={receiptId} />

        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={l.id} className="rounded-lg border border-gray-200 p-4">
              <input type="hidden" name="lineId" value={l.id} />
              <p className="font-medium">{l.title}</p>
              <p className="text-xs text-gray-500">
                Ordered {l.quantity_ordered}
                {l.quantity_remaining !== l.quantity_ordered && ` · still owed ${l.quantity_remaining}`}
                {l.standard_price !== null && ` · standard price ${formatNaira(l.standard_price)}`}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-600">
                    Quantity supplied (max {l.quantity_remaining})
                  </span>
                  <input name="quantity" inputMode="numeric" pattern="[0-9]*" required
                    value={qty[i]} onChange={(e) => setQty(qty.map((v, j) => (j === i ? e.target.value : v)))}
                    className={field} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-600">Unit price (₦)</span>
                  <input name="price" inputMode="decimal" required
                    value={price[i]} onChange={(e) => setPrice(price.map((v, j) => (j === i ? e.target.value : v)))}
                    className={field} />
                </label>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">
              Discount % (default for {roleLabel}: {defaultDiscount}%)
            </span>
            <input name="discountPercent" inputMode="decimal" required value={pct}
              onChange={(e) => setPct(e.target.value)} className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">
              Reason {needsReason ? "(required)" : "(only if price or discount differs)"}
            </span>
            <input name="discountReason" defaultValue={discountReason}
              required={needsReason} placeholder="e.g. bulk order agreed by phone" className={field} />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Note on receipt (optional)</span>
          <input name="notes" defaultValue={notes} maxLength={300} className={field} />
        </label>

        <div className="rounded-lg bg-gray-50 p-4 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatNaira(totals.subtotal)}</span></div>
          <div className="flex justify-between"><span>Discount</span><span>−{formatNaira(totals.discount)}</span></div>
          <div className="mt-1 flex justify-between border-t border-gray-200 pt-2 text-base font-bold">
            <span>Total</span><span>{formatNaira(totals.total)}</span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            This is a preview. The saved total is calculated by the system when you save.
          </p>
        </div>

        {saveState.message && (
          <p role="alert" className={`rounded-lg px-4 py-3 text-sm ${saveState.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
            {saveState.message}
          </p>
        )}

        <button type="submit" disabled={saving}
          className="w-full rounded-lg border border-green-700 px-5 py-3 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60 sm:w-auto">
          {saving ? "Saving..." : "Save draft"}
        </button>
      </form>

      <form action={issueAction} className="border-t border-gray-200 pt-5">
        <input type="hidden" name="receiptId" value={receiptId} />
        <p className="mb-3 text-sm text-gray-600">
          Save the draft first. Issuing locks the receipt, gives it a number and takes the copies
          off your counted stock. After that it can only be voided.
        </p>
        {issueState.message && (
          <p role="alert" className={`mb-3 rounded-lg px-4 py-3 text-sm ${issueState.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
            {issueState.message}
          </p>
        )}
        <button type="submit" disabled={issuing}
          className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto">
          {issuing ? "Issuing..." : "Issue receipt"}
        </button>
      </form>
    </div>
  );
}
