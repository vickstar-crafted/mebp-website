"use client";

import { useActionState, useRef, useState } from "react";
import {
  logCollectionAction,
  type LogCollectionState,
} from "@/lib/actions/collections";
import { formatNaira } from "@/lib/company";
import type { CollectionRow } from "@/lib/services/collections";

const initial: LogCollectionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600";

const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
};

function todayLagos() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function when(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type Review = {
  amount: string;
  method: string;
  reference: string;
  date: string;
};

export default function StaffCollections({
  orderId,
  collections,
  canLog = true,
}: {
  orderId: string;
  collections: CollectionRow[];
  /** False once the order is paid in full: no more money can be logged. */
  canLog?: boolean;
}) {
  const [state, formAction, pending] = useActionState(logCollectionAction, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const [method, setMethod] = useState("cash");
  const [review, setReview] = useState<Review | null>(null);
  const [reviewedAt, setReviewedAt] = useState<LogCollectionState | null>(null);
  // The check closes by itself once the server has answered.
  const showReview = review !== null && reviewedAt === state;

  function openReview() {
    const form = formRef.current;
    if (!form || !form.reportValidity()) return;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    setReview({
      amount: value("amount"),
      method: value("method"),
      reference: value("reference"),
      date: value("collectedOn"),
    });
    setReviewedAt(state);
  }

  const reviewAmount = review ? Number(review.amount.replace(/,/g, "")) : 0;

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900">Payments I collected</h2>
      <p className="mt-1 text-base text-gray-600">
        Record any money you collect for this order. The office checks each one and confirms it
        before it counts.
      </p>

      {collections.length > 0 && (
        <ul className="mt-4 divide-y divide-gray-100">
          {collections.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-base font-semibold text-gray-900">
                  {formatNaira(c.amount)} · {METHOD_LABEL[c.method] ?? c.method}
                  {c.reference ? ` · ${c.reference}` : ""}
                </p>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${
                    c.status === "pending"
                      ? "bg-amber-100 text-amber-800"
                      : c.status === "confirmed"
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-800"
                  }`}
                >
                  {c.status === "pending"
                    ? "Waiting for the office"
                    : c.status === "confirmed"
                      ? "Confirmed"
                      : "Not accepted"}
                </span>
              </div>
              <p className="mt-1 text-sm text-gray-500">Collected on {when(c.collected_at)}</p>
              {c.note && <p className="text-sm text-gray-600">Note: {c.note}</p>}
              {c.status === "rejected" && c.reject_reason && (
                <p className="mt-1 text-sm text-red-700">
                  The office says: {c.reject_reason}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {!canLog && (
        <p className="mt-5 border-t border-gray-100 pt-5 text-base font-medium text-green-700">
          This order is paid in full. No more payments are needed.
        </p>
      )}

      <form
        ref={formRef}
        action={formAction}
        hidden={!canLog}
        className="mt-5 space-y-4 border-t border-gray-100 pt-5"
      >
        <h3 className="text-lg font-semibold text-gray-900">Record a payment I collected</h3>
        <input type="hidden" name="orderId" value={orderId} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-base font-medium text-gray-700">
              Amount I collected (₦)
            </span>
            <input name="amount" required inputMode="decimal" placeholder="For example 15000" className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-medium text-gray-700">How was it paid?</span>
            <select
              name="method"
              value={method}
              onChange={(event) => setMethod(event.target.value)}
              className={field}
            >
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="cheque">Cheque</option>
            </select>
          </label>
          {method !== "cash" && (
            <label className="block">
              <span className="mb-1 block text-base font-medium text-gray-700">
                {method === "cheque" ? "Cheque number" : "Transfer reference (from the bank alert)"}
              </span>
              <input name="reference" required minLength={3} maxLength={100} className={field} />
              {method !== "cheque" && (
                <span className="mt-1 block text-sm text-gray-600">
                  Type the reference or session ID shown on the bank alert. If you cannot find one, type the sender&apos;s account name.
                </span>
              )}
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-base font-medium text-gray-700">Date collected</span>
            <input type="date" name="collectedOn" defaultValue={todayLagos()} max={todayLagos()} className={field} />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-base font-medium text-gray-700">Note (optional)</span>
          <input name="note" maxLength={500} className={field} />
        </label>

        {state.message && (
          <p
            role="alert"
            className={`rounded-lg px-4 py-3 text-base ${
              state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
            }`}
          >
            {state.message}
          </p>
        )}

        {!showReview && (
          <button
            type="button"
            onClick={openReview}
            className="min-h-12 w-full rounded-lg bg-green-700 px-6 text-base font-semibold text-white hover:bg-green-800 sm:w-auto"
          >
            Check this payment
          </button>
        )}

        {showReview && review && (
          <div className="space-y-3 rounded-xl border-2 border-green-600 bg-green-50 p-4">
            <p className="text-lg font-bold text-gray-900">Please check before you save</p>
            <p className="text-base text-gray-900">
              Amount: <span className="font-bold">{formatNaira(reviewAmount)}</span>
            </p>
            <p className="text-base text-gray-900">
              Paid by: {METHOD_LABEL[review.method] ?? review.method}
              {review.reference ? ` · ${review.reference}` : ""}
            </p>
            <p className="text-sm text-gray-700">
              You cannot change this once it is saved. If it is wrong, the office can refuse it
              and you can record it again.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                autoFocus
                disabled={pending}
                onClick={() => setReview(null)}
                className="min-h-12 rounded-lg border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Go back and change
              </button>
              <button
                type="submit"
                disabled={pending}
                className="min-h-12 rounded-lg bg-green-700 px-5 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-50"
              >
                {pending ? "Saving..." : "Yes, save this payment"}
              </button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
