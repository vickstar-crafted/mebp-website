"use client";

import { useActionState } from "react";
import {
  createBook,
  updateBook,
  type ActionState,
} from "./manage-actions";

type Props = {
  categories: { id: number; name: string }[];
  book?: {
    id: number;
    slug: string | null;
    title: string;
    category_id: number | null;
    description: string | null;
    featured: boolean | null;
    display_order: number | null;
  };
};

const initial: ActionState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export default function BookForm({ categories, book }: Props) {
  const [state, action, pending] = useActionState(
    book ? updateBook : createBook,
    initial
  );

  return (
    <form action={action} className="space-y-5">
      {book && (
        <>
          <input type="hidden" name="bookId" value={book.id} />
          <input type="hidden" name="slug" value={book.slug ?? ""} />
        </>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Title</span>
        <input name="title" required minLength={3} maxLength={200}
          defaultValue={book?.title ?? ""} className={field} />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Category</span>
        <select name="categoryId" required defaultValue={book?.category_id ?? ""} className={field}>
          <option value="" disabled>Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Description (optional)</span>
        <textarea name="description" rows={4} defaultValue={book?.description ?? ""} className={field} />
      </label>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Display order (optional)</span>
          <input name="displayOrder" inputMode="numeric" pattern="[0-9]*"
            defaultValue={book?.display_order ?? ""} className={field} />
        </label>

        <label className="flex items-center gap-3 self-end py-3">
          <input type="checkbox" name="featured" defaultChecked={book?.featured ?? false}
            className="h-5 w-5 rounded border-gray-300" />
          <span className="text-sm font-medium text-gray-700">Feature on the home page</span>
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">
          Cover image {book ? "(leave empty to keep the current one)" : "(optional)"}
        </span>
        <input type="file" name="cover" accept="image/jpeg,image/png,image/webp"
          className="block w-full text-sm text-gray-600 file:mr-4 file:rounded-lg file:border-0 file:bg-green-50 file:px-4 file:py-2.5 file:font-medium file:text-green-700" />
        <span className="mt-1 block text-xs text-gray-500">JPEG, PNG or WebP, up to 5 MB.</span>
      </label>

      {state.message && (
        <p role="alert" className={`rounded-lg px-4 py-3 text-sm ${state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending}
        className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-green-800 disabled:opacity-60 sm:w-auto">
        {pending ? "Saving..." : book ? "Save changes" : "Add book"}
      </button>
    </form>
  );
}
