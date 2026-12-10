"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  confirmCollection,
  rejectCollection,
  type CollectionActionState,
} from "@/app/admin/(protected)/collections/actions";
import { formatNaira } from "@/lib/company";
import type { AdminCollection } from "@/lib/services/collections";

const initial: CollectionActionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600";

export const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
};

function when(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminCollectionCard({
  collection,
  showOrderLink = true,
}: {
  collection: AdminCollection;
  showOrderLink?: boolean;
}) {
  const [confirmState, confirmAction, confirming] = useActionState(confirmCollection, initial);
  const [rejectState, rejectAction, rejecting] = useActionState(rejectCollection, initial);
  const [rejectOpen, setRejectOpen] = useState(false);
  const c = collection;
  const pending = c.status === "pending";

  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-bold text-gray-900">{formatNaira(c.amount)}</p>
          <p className="mt-0.5 text-base text-gray-700">
            {METHOD_LABEL[c.method] ?? c.method}
            {c.reference ? ` · ${c.reference}` : ""}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            pending
              ? "bg-amber-100 text-amber-800"
              : c.status === "confirmed"
                ? "bg-green-100 text-green-800"
                : "bg-red-100 text-red-800"
          }`}
        >
          {pending ? "Waiting for you" : c.status === "confirmed" ? "Confirmed" : "Not accepted"}
        </span>
      </div>

      <p className="mt-3 text-sm text-gray-600">
        Collected by <span className="font-medium text-gray-900">{c.staff_name}</span> on{" "}
        {when(c.collected_at)} · {c.school_name} ·{" "}
        {showOrderLink ? (
          <Link
            href={`/admin/sales-orders/${c.sales_order_id}`}
            className="font-medium text-green-700 hover:underline"
          >
            {c.order_reference}
          </Link>
        ) : (
          c.order_reference
        )}
      </p>
      {c.note && <p className="mt-1 text-sm text-gray-600">Note: {c.note}</p>}
      {c.status === "rejected" && c.reject_reason && (
        <p className="mt-1 text-sm text-red-700">Reason: {c.reject_reason}</p>
      )}

      {pending && (
        <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
          {c.receipts.length === 0 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              No receipt on this order is waiting for payment. Issue a receipt first, then come
              back and confirm this payment.
            </p>
          ) : (
            <form action={confirmAction} className="space-y-3">
              <input type="hidden" name="collectionId" value={c.id} />
              <input type="hidden" name="orderId" value={c.sales_order_id} />
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">
                  Which receipt is this payment for?
                </span>
                <select name="receiptId" required defaultValue={c.receipts[0].id} className={field}>
                  {c.receipts.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.receipt_number ?? "Receipt"} · still owes {formatNaira(r.balance)}
                    </option>
                  ))}
                </select>
              </label>
              {confirmState.message && (
                <p
                  role="alert"
                  className={`rounded-lg px-3 py-2 text-sm ${
                    confirmState.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                  }`}
                >
                  {confirmState.message}
                </p>
              )}
              <button
                type="submit"
                disabled={confirming}
                className="min-h-12 w-full rounded-lg bg-green-700 px-5 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto"
              >
                {confirming ? "Confirming..." : "Yes, I received this money"}
              </button>
            </form>
          )}

          {!rejectOpen ? (
            <button
              type="button"
              onClick={() => setRejectOpen(true)}
              className="text-sm font-semibold text-red-700 hover:underline"
            >
              Do not accept this payment
            </button>
          ) : (
            <form action={rejectAction} className="space-y-3 rounded-lg border border-red-200 p-3">
              <input type="hidden" name="collectionId" value={c.id} />
              <input type="hidden" name="orderId" value={c.sales_order_id} />
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">
                  Why not? The staff member will see this.
                </span>
                <input name="reason" required minLength={3} maxLength={500} className={field} />
              </label>
              {rejectState.message && !rejectState.success && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {rejectState.message}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={rejecting}
                  className="min-h-12 rounded-lg bg-red-700 px-5 text-base font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                >
                  {rejecting ? "Saving..." : "Do not accept"}
                </button>
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="min-h-12 rounded-lg border border-gray-300 px-5 text-base font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
