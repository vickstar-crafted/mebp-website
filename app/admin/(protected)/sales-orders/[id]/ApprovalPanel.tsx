"use client";

import { useActionState, useState } from "react";
import {
  approveSalesOrderAction,
  rejectSalesOrderAction,
  type ApprovalState,
} from "../actions";

const initial: ApprovalState = { success: false, message: "" };

export default function ApprovalPanel({ orderId }: { orderId: string }) {
  const [approveState, approveAction, approving] = useActionState(approveSalesOrderAction, initial);
  const [rejectState, rejectAction, rejecting] = useActionState(rejectSalesOrderAction, initial);
  const [rejectOpen, setRejectOpen] = useState(false);

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900">This order needs your approval</h2>
      <p className="mt-1 text-base text-gray-700">
        Look through the books and quantities above. Once you approve it, you can prepare a
        receipt and the staff member can record payments for it.
      </p>

      <form action={approveAction} className="mt-4">
        <input type="hidden" name="orderId" value={orderId} />
        <button
          type="submit"
          disabled={approving}
          className="min-h-12 w-full rounded-lg bg-green-700 px-6 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto"
        >
          {approving ? "Approving..." : "Approve this order"}
        </button>
        {approveState.message && !approveState.success && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {approveState.message}
          </p>
        )}
      </form>

      {!rejectOpen ? (
        <button
          type="button"
          onClick={() => setRejectOpen(true)}
          className="mt-4 text-base font-semibold text-red-700 hover:underline"
        >
          Do not approve this order
        </button>
      ) : (
        <form action={rejectAction} className="mt-4 space-y-3 rounded-lg border border-red-200 bg-white p-4">
          <input type="hidden" name="orderId" value={orderId} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">
              Why not? The staff member will see this, and the order will be cancelled.
            </span>
            <input
              name="reason"
              required
              minLength={3}
              maxLength={500}
              className="w-full rounded-lg border border-gray-300 px-3 py-3 text-base outline-none focus:border-green-600"
            />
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
              {rejecting ? "Saving..." : "Do not approve"}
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
    </section>
  );
}
