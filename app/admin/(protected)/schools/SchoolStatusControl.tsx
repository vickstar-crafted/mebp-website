
"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  changeSchoolStatus,
  type SchoolActionState,
} from "./actions";

type SchoolStatusControlProps = {
  schoolId: string;
  schoolName: string;
  isActive: boolean;
};

const initialState: SchoolActionState = {
  success: false,
  message: "",
};

export default function SchoolStatusControl({
  schoolId,
  schoolName,
  isActive,
}: SchoolStatusControlProps) {
  const router = useRouter();

  const [isOpen, setIsOpen] = useState(false);

  const [state, formAction, pending] = useActionState(
    changeSchoolStatus,
    initialState
  );

  const targetStatus = !isActive;

  useEffect(() => {
    if (state.success) {
      setIsOpen(false);
      router.refresh();
    }
  }, [state, router]);

  function handleClose() {
    if (!pending) {
      setIsOpen(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={
          isActive
            ? "rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50"
            : "rounded-lg border border-green-200 px-3 py-2 text-xs font-medium text-green-700 transition hover:bg-green-50"
        }
      >
        {isActive ? "Deactivate" : "Reactivate"}
      </button>

      {state.success && (
        <p
          role="status"
          className="text-xs font-medium text-green-700"
        >
          {state.message}
        </p>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`school-status-title-${schoolId}`}
            className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-6 shadow-xl"
          >
            <div>
              <h2
                id={`school-status-title-${schoolId}`}
                className="text-lg font-semibold text-gray-900"
              >
                {targetStatus
                  ? "Reactivate School"
                  : "Deactivate School"}
              </h2>

              <p className="mt-2 text-sm text-gray-600">
                You are about to{" "}
                {targetStatus ? "reactivate" : "deactivate"}:
              </p>

              <p className="mt-1 font-semibold text-gray-900">
                {schoolName}
              </p>
            </div>

            <div
              className={
                targetStatus
                  ? "mt-5 rounded-lg bg-green-50 p-4 text-sm text-green-800"
                  : "mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800"
              }
            >
              {targetStatus ? (
                <p>
                  Reactivating this school will make it available
                  again for permitted Staff and Agent workflows.
                  Previous Staff assignments will not be restored
                  automatically.
                </p>
              ) : (
                <p>
                  Deactivating this school will prevent new Staff
                  assignments and remove it from active-school
                  selections. Existing orders and historical
                  records will remain preserved. Schools with
                  active Staff assignments cannot be deactivated.
                </p>
              )}
            </div>

            <form action={formAction} className="mt-5 space-y-4">
              <input
                type="hidden"
                name="schoolId"
                value={schoolId}
              />

              <input
                type="hidden"
                name="isActive"
                value={String(targetStatus)}
              />

              <div>
                <label
                  htmlFor={`school-status-reason-${schoolId}`}
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Reason for this change *
                </label>

                <textarea
                  id={`school-status-reason-${schoolId}`}
                  name="reason"
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={4}
                  placeholder={
                    targetStatus
                      ? "Explain why this school is being reactivated..."
                      : "Explain why this school is being deactivated..."
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-400"
                />

                <p className="mt-1 text-xs text-gray-500">
                  Enter between 5 and 1,000 characters. This
                  reason will be permanently recorded in the
                  school status history.
                </p>
              </div>

              {!state.success && state.message && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {state.message}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={pending}
                  className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={pending}
                  className={
                    targetStatus
                      ? "rounded-lg bg-green-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
                      : "rounded-lg bg-red-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
                  }
                >
                  {pending
                    ? "Processing..."
                    : targetStatus
                      ? "Confirm Reactivation"
                      : "Confirm Deactivation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
