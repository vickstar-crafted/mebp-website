"use client";

import { useActionState } from "react";
import {
  saveRoleDiscount,
  savePersonDiscount,
  type DiscountActionState,
} from "./actions";

const initial: DiscountActionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export function RoleDiscountForm({ role, label, percent }: { role: "staff" | "agent"; label: string; percent: number }) {
  const [state, action, pending] = useActionState(saveRoleDiscount, initial);
  return (
    <form action={action} className="rounded-xl border border-gray-200 bg-white p-5">
      <input type="hidden" name="role" value={role} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">{label} default discount (%)</span>
        <input name="percent" inputMode="decimal" required defaultValue={percent} className={field} />
      </label>
      {state.message && (
        <p role="alert" className={`mt-3 text-sm ${state.success ? "text-green-700" : "text-red-700"}`}>{state.message}</p>
      )}
      <button type="submit" disabled={pending}
        className="mt-4 w-full rounded-lg bg-green-700 px-4 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto">
        {pending ? "Saving..." : "Save"}
      </button>
    </form>
  );
}

export function PersonDiscountForm({
  profileId, current, note,
}: { profileId: string; current: number | null; note: string }) {
  const [state, action, pending] = useActionState(savePersonDiscount, initial);
  return (
    <form action={action} className="grid grid-cols-1 gap-2 sm:grid-cols-[7rem_1fr_auto] sm:items-end">
      <input type="hidden" name="profileId" value={profileId} />
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-gray-600">Special %</span>
        <input name="percent" inputMode="decimal" defaultValue={current ?? ""} placeholder="default" className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-gray-600">Reason</span>
        <input name="note" defaultValue={note} placeholder="Why this client gets a different rate" className={field} />
      </label>
      <button type="submit" disabled={pending}
        className="rounded-lg border border-green-700 px-4 py-3 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60 sm:py-2">
        {pending ? "Saving..." : "Save"}
      </button>
      {state.message && (
        <p role="alert" className={`text-sm sm:col-span-3 ${state.success ? "text-green-700" : "text-red-700"}`}>{state.message}</p>
      )}
    </form>
  );
}
