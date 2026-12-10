"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import LocationInput from "@/components/LocationInput";
import {
  createSalesOrderAction,
  type CreateOrderState,
} from "@/lib/actions/sales-orders";

type Book = {
  id: number;
  title: string;
  category: string | null;
};

type NewOrderFormProps = {
  books: Book[];
  schoolSuggestions?: string[];
};

const initialState: CreateOrderState = { success: false, message: "" };

// text-base (16px) stops iOS Safari zooming in when a field is focused.
const fieldClass =
  "w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 outline-none focus:border-green-600 focus:ring-2 focus:ring-green-100";

const MAX_QUANTITY = 100000;
const MAX_SEARCH_RESULTS = 25;

export default function NewOrderForm({
  books,
  schoolSuggestions = [],
}: NewOrderFormProps) {
  const [state, formAction, pending] = useActionState(
    createSalesOrderAction,
    initialState
  );

  const formRef = useRef<HTMLFormElement>(null);
  const [review, setReview] = useState<{
    school: string;
    phone: string;
    location: string;
    notes: string;
  } | null>(null);
  // The check closes by itself once the server answers (a new `state`).
  const [reviewedAt, setReviewedAt] = useState<CreateOrderState | null>(null);
  const showReview = review !== null && reviewedAt === state;

  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<number, number>>({});

  const bookLookup = useMemo(
    () => new Map(books.map((book) => [book.id, book])),
    [books]
  );

  const selected = Object.entries(quantities)
    .map(([id, quantity]) => ({ book: bookLookup.get(Number(id)), quantity }))
    .filter(
      (entry): entry is { book: Book; quantity: number } =>
        entry.book !== undefined
    );

  const totalCopies = selected.reduce((sum, entry) => sum + entry.quantity, 0);

  const query = search.trim().toLowerCase();

  const results = useMemo(() => {
    const matches = books.filter(
      (book) =>
        quantities[book.id] === undefined &&
        (query === "" ||
          book.title.toLowerCase().includes(query) ||
          (book.category ?? "").toLowerCase().includes(query))
    );

    return matches.slice(0, MAX_SEARCH_RESULTS);
  }, [books, quantities, query]);

  function openReview() {
    const form = formRef.current;
    if (!form || !form.reportValidity()) return;

    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();

    setReview({
      school: text("schoolName"),
      phone: text("phone"),
      location: text("location"),
      notes: text("notes"),
    });
    setReviewedAt(state);
  }

  function addBook(id: number) {
    setQuantities((current) => ({ ...current, [id]: 1 }));
  }

  function setQuantity(id: number, value: number) {
    const clamped = Math.min(
      Math.max(Number.isFinite(value) ? Math.floor(value) : 1, 1),
      MAX_QUANTITY
    );

    setQuantities((current) => ({ ...current, [id]: clamped }));
  }

  function removeBook(id: number) {
    setQuantities((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  const itemsJson = JSON.stringify(
    selected.map((entry) => ({
      id: entry.book.id,
      quantity: entry.quantity,
    }))
  );

  return (
    <form ref={formRef} action={formAction} className="space-y-6">
      <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Step 1: Who is this order for?
        </h2>

        <div>
          <label
            htmlFor="schoolName"
            className="mb-1.5 block text-sm font-medium text-gray-700"
          >
            School or customer name *
          </label>
          <input
            id="schoolName"
            name="schoolName"
            type="text"
            required
            minLength={2}
            maxLength={200}
            list="school-suggestions"
            autoComplete="off"
            className={fieldClass}
          />
          {schoolSuggestions.length > 0 && (
            <datalist id="school-suggestions">
              {schoolSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="phone"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              Phone number
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              maxLength={30}
              autoComplete="off"
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="location"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              Location
            </label>
            <LocationInput
              id="location"
              name="location"
              maxLength={200}
              placeholder="Town or address"
              className="rounded-lg"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="notes"
            className="mb-1.5 block text-sm font-medium text-gray-700"
          >
            Notes
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            maxLength={1000}
            className={fieldClass}
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Step 2: Choose the books
        </h2>

        <div>
          <label
            htmlFor="book-search"
            className="mb-1.5 block text-sm font-medium text-gray-700"
          >
            Search for a book to add
          </label>
          <input
            id="book-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Type a title or category"
            autoComplete="off"
            className={fieldClass}
          />
        </div>

        {results.length === 0 ? (
          <p className="text-sm text-gray-500">
            {books.length === 0
              ? "No books are available to order right now."
              : "No more books match your search."}
          </p>
        ) : (
          <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
            {results.map((book) => (
              <li
                key={book.id}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {book.title}
                  </p>
                  {book.category && (
                    <p className="text-xs text-gray-500">{book.category}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => addBook(book.id)}
                  className="min-h-11 shrink-0 rounded-lg border border-green-700 px-4 text-sm font-semibold text-green-700 transition hover:bg-green-50"
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        )}

        {query === "" && books.length > MAX_SEARCH_RESULTS && (
          <p className="text-xs text-gray-500">
            Showing the first {MAX_SEARCH_RESULTS} books. Type to find others.
          </p>
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          Step 3: Check your list, then send it
        </h2>

        {selected.length === 0 ? (
          <p className="text-sm text-gray-500">
            No books added yet. Search above and tap Add next to a book.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {selected.map(({ book, quantity }) => (
              <li
                key={book.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="min-w-0 text-sm font-medium text-gray-900">
                  {book.title}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Decrease quantity of ${book.title}`}
                    onClick={() => setQuantity(book.id, quantity - 1)}
                    className="min-h-11 min-w-11 rounded-lg border border-gray-300 text-lg text-gray-700 hover:bg-gray-50"
                  >
                    −
                  </button>

                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_QUANTITY}
                    value={quantity}
                    aria-label={`Quantity of ${book.title}`}
                    onChange={(event) =>
                      setQuantity(book.id, Number(event.target.value))
                    }
                    className="min-h-11 w-20 rounded-lg border border-gray-300 px-2 text-center text-base text-gray-900 outline-none focus:border-green-600 focus:ring-2 focus:ring-green-100"
                  />

                  <button
                    type="button"
                    aria-label={`Increase quantity of ${book.title}`}
                    onClick={() => setQuantity(book.id, quantity + 1)}
                    className="min-h-11 min-w-11 rounded-lg border border-gray-300 text-lg text-gray-700 hover:bg-gray-50"
                  >
                    +
                  </button>

                  <button
                    type="button"
                    onClick={() => removeBook(book.id)}
                    className="min-h-11 rounded-lg px-3 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="border-t border-gray-100 pt-4 text-sm font-medium text-gray-700">
          {selected.length} {selected.length === 1 ? "book" : "books"} ·{" "}
          {totalCopies.toLocaleString()}{" "}
          {totalCopies === 1 ? "copy" : "copies"}
        </p>
      </section>

      <input type="hidden" name="items" value={itemsJson} />

      {state.message && !state.success && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {state.message}
        </p>
      )}

      <div>
        <button
          type="button"
          onClick={openReview}
          disabled={pending || selected.length === 0}
          className="min-h-12 w-full rounded-lg bg-green-700 px-6 py-3 text-base font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          Check and Send Order
        </button>
        <p className="mt-2 text-sm text-gray-600">
          You will see a final check before the order is sent.
        </p>
      </div>

      {showReview && review && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="final-check-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !pending) setReview(null);
            }}
            className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
          >
            <div className="overflow-y-auto p-5 sm:p-6">
              <h2
                id="final-check-title"
                className="text-xl font-bold text-gray-900"
              >
                Please check your order
              </h2>
              <p className="mt-1 text-base text-gray-600">
                Read it through once more before you send it.
              </p>

              <dl className="mt-4 space-y-3 text-base">
                <div>
                  <dt className="text-sm font-semibold text-gray-500">
                    Order is for
                  </dt>
                  <dd className="font-semibold text-gray-900">
                    {review.school}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-semibold text-gray-500">
                    Phone number
                  </dt>
                  <dd className="text-gray-900">
                    {review.phone || "None given"}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-semibold text-gray-500">
                    Location
                  </dt>
                  <dd className="text-gray-900">
                    {review.location || "None given"}
                  </dd>
                </div>
                {review.notes && (
                  <div>
                    <dt className="text-sm font-semibold text-gray-500">
                      Notes
                    </dt>
                    <dd className="whitespace-pre-line text-gray-900">
                      {review.notes}
                    </dd>
                  </div>
                )}
              </dl>

              <h3 className="mt-5 text-sm font-semibold text-gray-500">
                Books ordered
              </h3>
              <ul className="mt-1 divide-y divide-gray-100 rounded-lg border border-gray-200">
                {selected.map(({ book, quantity }) => (
                  <li
                    key={book.id}
                    className="flex items-start justify-between gap-3 px-3 py-2"
                  >
                    <span className="min-w-0 text-base text-gray-900">
                      {book.title}
                      {quantity >= 100 && (
                        <span className="mt-0.5 block text-sm font-semibold text-amber-700">
                          That is a lot of copies. Is the number right?
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-base font-bold text-gray-900">
                      × {quantity.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>

              <p className="mt-3 text-base font-semibold text-gray-900">
                Total: {selected.length}{" "}
                {selected.length === 1 ? "book" : "books"} ·{" "}
                {totalCopies.toLocaleString()}{" "}
                {totalCopies === 1 ? "copy" : "copies"}
              </p>

              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                After you send it, you cannot change this order. If something
                is wrong later, ask the office to cancel it and send a new one.
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-gray-200 p-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                autoFocus
                disabled={pending}
                onClick={() => setReview(null)}
                className="min-h-12 rounded-lg border border-gray-300 px-5 text-base font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Go back and change
              </button>
              <button
                type="submit"
                disabled={pending}
                className="min-h-12 rounded-lg bg-green-700 px-5 text-base font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pending ? "Sending order..." : "Yes, send this order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
