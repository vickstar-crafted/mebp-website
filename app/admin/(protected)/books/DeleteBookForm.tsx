"use client";

import { useActionState } from "react";
import { deleteBook, type ActionState } from "./manage-actions";

const initial: ActionState = { success: false, message: "" };

export default function DeleteBookForm({ bookId }: { bookId: number }) {
  const [state, action, pending] = useActionState(deleteBook, initial);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="bookId" value={bookId} />
      <p className="text-sm text-gray-600">
        Only books that were never ordered or priced can be deleted. Otherwise,
        mark the book out of stock instead. Type <strong>delete</strong> to confirm.
      </p>
      <input name="confirm" autoComplete="off"
        className="w-full rounded-lg border border-gray-300 px-3 py-3 text-base sm:py-2 sm:text-sm" />
      {state.message && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{state.message}</p>
      )}
      <button type="submit" disabled={pending}
        className="w-full rounded-lg border border-red-300 px-5 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 sm:w-auto">
        {pending ? "Deleting..." : "Delete this book"}
      </button>
    </form>
  );
}
