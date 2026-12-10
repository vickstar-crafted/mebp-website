"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateSalesOrderStatusAction } from "../actions";

const STATUSES = ["Pending", "Processing", "Completed", "Cancelled"] as const;

type Props = {
  orderId: string;
  currentStatus: string;
};

export default function SalesOrderStatusEditor({
  orderId,
  currentStatus,
}: Props) {
  const [status, setStatus] = useState(currentStatus);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    setMessage("");
    setSuccess(false);

    startTransition(async () => {
      const result = await updateSalesOrderStatusAction(orderId, status);

      setMessage(result.message);
      setSuccess(result.success);

      if (result.success) {
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold text-gray-900">
        Update Status
      </h2>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label
            htmlFor="sales-order-status"
            className="mb-2 block text-sm font-medium text-gray-700"
          >
            Status
          </label>

          <select
            id="sales-order-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            disabled={isPending}
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 outline-none focus:border-green-600 focus:ring-2 focus:ring-green-100"
          >
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isPending || status === currentStatus}
          className="min-h-12 rounded-lg bg-green-700 px-6 py-3 font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save Status"}
        </button>
      </div>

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
    </div>
  );
}
