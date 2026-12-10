"use client";

import { useActionState, useState } from "react";
import { saveStock, type ActionState } from "./manage-actions";

type Props = {
  bookId: number;
  quantity: number | null;
  threshold: number;
};

const initial: ActionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export default function StockForm({ bookId, quantity, threshold }: Props) {
  const [state, action, pending] = useActionState(saveStock, initial);
  const counted = quantity !== null;
  const [type, setType] = useState<"count" | "adjustment">(counted ? "adjustment" : "count");

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="bookId" value={bookId} />
      <input type="hidden" name="type" value={type} />

      {counted && (
        <div className="flex gap-2 text-sm">
          {(["adjustment", "count"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setType(t)}
              className={`rounded-lg border px-3 py-2 font-medium ${type === t ? "border-green-700 bg-green-50 text-green-700" : "border-gray-300 text-gray-600"}`}>
              {t === "adjustment" ? "Adjust (with reason)" : "Recount"}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">
            {type === "count" ? "Copies counted" : "New quantity"}
          </span>
          <input name="quantity" required inputMode="numeric" pattern="[0-9]*"
            defaultValue={quantity ?? ""} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Low-stock warning at</span>
          <input name="threshold" inputMode="numeric" pattern="[0-9]*"
            defaultValue={threshold} className={field} />
        </label>
      </div>

      {type === "adjustment" && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Reason for the change</span>
          <input name="reason" required minLength={3} placeholder="e.g. damaged in transit"
            className={field} />
        </label>
      )}

      {state.message && (
        <p role="alert" className={`rounded-lg px-4 py-3 text-sm ${state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending}
        className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto">
        {pending ? "Saving..." : type === "count" ? "Save count" : "Save adjustment"}
      </button>
    </form>
  );
}
