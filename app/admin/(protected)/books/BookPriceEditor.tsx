
"use client";

import { useEffect, useState, useActionState } from "react";
import { useRouter } from "next/navigation";
import {
  setBookPrice,
  type BookPriceActionState,
} from "./actions";

type Props = {
  bookId: number;
  bookTitle: string;
  currentPrice: number | string | null;
};

const initialState: BookPriceActionState = {
  success: false,
  message: "",
};

export default function BookPriceEditor({
  bookId,
  bookTitle,
  currentPrice,
}: Props) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  const [state, formAction, pending] = useActionState(
    setBookPrice,
    initialState
  );

  const isConfigured = currentPrice !== null;

  useEffect(() => {
    if (state.success) {
      setIsOpen(false);
      router.refresh();
    }
  }, [state.success, router]);

  return (
    <div>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
      >
        {isOpen
          ? "Close"
          : isConfigured
            ? "Update Price"
            : "Set Price"}
      </button>

      {state.success && (
        <p
          role="status"
          className="mt-2 text-xs font-medium text-green-700"
        >
          {state.message}
        </p>
      )}

      {isOpen && (
        <div className="mt-3 w-72 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 className="font-semibold text-gray-900">
            {isConfigured ? "Update Standard Price" : "Set Standard Price"}
          </h3>

          <p className="mt-1 text-xs text-gray-500">
            {bookTitle}
          </p>

          {isConfigured && (
            <p className="mt-3 text-sm text-gray-600">
              Current price:{" "}
              <strong>
                ₦
                {Number(currentPrice).toLocaleString("en-NG", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </strong>
            </p>
          )}

          <form action={formAction} className="mt-4 space-y-3">
            <input type="hidden" name="bookId" value={bookId} />

            <div>
              <label
                htmlFor={`price-${bookId}`}
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Standard Price (NGN)
              </label>

              <input
                id={`price-${bookId}`}
                name="price"
                type="number"
                min="0.01"
                max="999999999999.99"
                step="0.01"
                required
                defaultValue={currentPrice ?? ""}
                placeholder="Enter book price"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor={`reason-${bookId}`}
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Reason for price change
              </label>

              <textarea
                id={`reason-${bookId}`}
                name="reason"
                required
                minLength={3}
                maxLength={500}
                rows={3}
                placeholder="Explain why this price is being set or changed..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            {!state.success && state.message && (
              <p
                role="alert"
                className="text-xs text-red-600"
              >
                {state.message}
              </p>
            )}

            <button
              type="submit"
              disabled={pending}
              className="w-full rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save Standard Price"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
