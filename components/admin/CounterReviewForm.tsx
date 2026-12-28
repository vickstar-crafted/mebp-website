"use client";

import { useActionState } from "react";
import {
  reviewCounterInvoice,
  type CounterReviewState,
} from "@/app/admin/(protected)/counter-invoices/actions";

const initial: CounterReviewState = { success: false, message: "" };

export default function CounterReviewForm({ number }: { number: string }) {
  const [state, action, pending] = useActionState(reviewCounterInvoice, initial);

  return (
    <form action={action} className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <input type="hidden" name="number" value={number} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">
          Your note (what you checked, or why it is wrong)
        </span>
        <input
          name="note"
          required
          minLength={3}
          maxLength={300}
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600"
        />
      </label>
      {state.message && (
        <p
          role="alert"
          className={`rounded-lg px-3 py-2 text-sm ${
            state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
          }`}
        >
          {state.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="decision"
          value="accepted"
          disabled={pending}
          className="min-h-12 rounded-lg bg-green-700 px-5 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-60"
        >
          Accept — I have checked it
        </button>
        <button
          type="submit"
          name="decision"
          value="rejected"
          disabled={pending}
          className="min-h-12 rounded-lg bg-red-700 px-5 text-base font-semibold text-white hover:bg-red-800 disabled:opacity-60"
        >
          Reject — something is wrong
        </button>
      </div>
    </form>
  );
}
