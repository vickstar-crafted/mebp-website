"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateSalesOrderStatusAction } from "../actions";

type Props = {
  orderId: string;
  currentStatus: string;
  /** True when the order was cancelled by hand (not rejected) and can be re-opened. */
  canReopen: boolean;
};

export default function SalesOrderStatusEditor({
  orderId,
  currentStatus,
  canReopen,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const cancelled = currentStatus === "Cancelled";

  function change(status: "Cancelled" | "Pending") {
    setMessage("");
    setSuccess(false);

    startTransition(async () => {
      const result = await updateSalesOrderStatusAction(orderId, status);

      setMessage(result.message);
      setSuccess(result.success);
      setConfirming(false);

      if (result.success) {
        router.refresh();
      }
    });
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-gray-900">Order status</h2>

      <p className="mt-2 text-base text-gray-700">
        This order is <strong>{currentStatus}</strong>.
      </p>
      <p className="mt-1 text-sm text-gray-600">
        The status changes by itself: it becomes Processing when you supply
        books, and Completed when everything is supplied and fully paid. You
        only need to use this box to cancel an order.
      </p>

      {!cancelled && !confirming && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={isPending}
          className="mt-4 min-h-12 rounded-lg border border-red-300 bg-white px-6 py-3 font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Cancel this order
        </button>
      )}

      {!cancelled && confirming && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-base font-medium text-red-800">
            Cancel this order? It will not go ahead. You can re-open it later.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => change("Cancelled")}
              disabled={isPending}
              className="min-h-12 rounded-lg bg-red-700 px-6 py-3 font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Cancelling..." : "Yes, cancel this order"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={isPending}
              className="min-h-12 rounded-lg border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-800 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              No, keep it
            </button>
          </div>
        </div>
      )}

      {cancelled && canReopen && (
        <button
          type="button"
          onClick={() => change("Pending")}
          disabled={isPending}
          className="mt-4 min-h-12 rounded-lg bg-green-700 px-6 py-3 font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Re-opening..." : "Re-open this order"}
        </button>
      )}

      {cancelled && !canReopen && (
        <p className="mt-3 text-sm text-gray-600">
          This order was not approved, so it cannot be re-opened. If the
          customer still wants the books, ask them to send a new order.
        </p>
      )}

      {message && (
        <p
          role="status"
          className={`mt-4 rounded-lg px-4 py-3 text-sm font-medium ${
            success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
          }`}
        >
          {message}
        </p>
      )}
    </section>
  );
}
