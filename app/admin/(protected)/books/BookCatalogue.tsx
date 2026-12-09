
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import BookPriceEditor from "./BookPriceEditor";

type Book = {
  id: number;
  title: string;
  category_name: string | null;
  in_stock: boolean | null;
  display_order: number | null;
  price: {
    standard_price: number | string;
    currency: string;
    updated_at: string;
  } | null;
};

type Props = {
  books: Book[];
};

type PricingFilter = "all" | "configured" | "unconfigured";

export default function BookCatalogue({ books }: Props) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [pricingFilter, setPricingFilter] =
    useState<PricingFilter>("all");

  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          books
            .map((book) => book.category_name)
            .filter((value): value is string => Boolean(value))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return books.filter((book) => {
      const matchesSearch =
        !normalizedSearch ||
        book.title.toLowerCase().includes(normalizedSearch);

      const matchesCategory =
        category === "all" || book.category_name === category;

      const matchesPricing =
        pricingFilter === "all" ||
        (pricingFilter === "configured" && book.price !== null) ||
        (pricingFilter === "unconfigured" && book.price === null);

      return matchesSearch && matchesCategory && matchesPricing;
    });
  }, [books, search, category, pricingFilter]);

  const configuredPrices = books.filter(
    (book) => book.price !== null
  ).length;

  const unconfiguredPrices = books.length - configuredPrices;

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total Books</p>
          <p className="mt-2 text-2xl font-semibold">{books.length}</p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Prices Configured</p>
          <p className="mt-2 text-2xl font-semibold">
            {configuredPrices}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Awaiting Pricing</p>
          <p className="mt-2 text-2xl font-semibold">
            {unconfiguredPrices}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="space-y-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="font-semibold">Book Catalogue</h2>
            <p className="mt-1 text-sm text-gray-500">
              Standard book prices are visible only to Admin users.
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search books by title..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
            />

            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="all">All categories</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={pricingFilter}
              onChange={(event) =>
                setPricingFilter(event.target.value as PricingFilter)
              }
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
            >
              <option value="all">All pricing statuses</option>
              <option value="configured">Configured</option>
              <option value="unconfigured">Awaiting price</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500">
            <span>
              Showing {filteredBooks.length} of {books.length} books
            </span>

            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCategory("all");
                setPricingFilter("all");
              }}
              className="font-medium text-gray-700 hover:text-black"
            >
              Clear filters
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-5 py-3 font-medium">Book</th>
                <th className="px-5 py-3 font-medium">Category</th>
                <th className="px-5 py-3 font-medium">Availability</th>
                <th className="px-5 py-3 font-medium">Standard Price</th>
                <th className="px-5 py-3 font-medium">Pricing Status</th>
                <th className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {filteredBooks.map((book) => (
                <tr key={book.id}>
                  <td className="px-5 py-4 font-medium text-gray-900">
                    {book.title}
                  </td>

                  <td className="px-5 py-4 text-gray-600">
                    {book.category_name ?? "Uncategorised"}
                  </td>

                  <td className="px-5 py-4">
                    {book.in_stock ? "In stock" : "Unavailable"}
                  </td>

                  <td className="px-5 py-4">
                    {book.price
                      ? `₦${Number(
                          book.price.standard_price
                        ).toLocaleString("en-NG", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : "Not configured"}
                  </td>

                  <td className="px-5 py-4">
                    {book.price ? (
                      <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                        Configured
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                        Awaiting price
                      </span>
                    )}
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex min-w-32 flex-col items-start gap-2">
                      <BookPriceEditor
                        bookId={book.id}
                        bookTitle={book.title}
                        currentPrice={book.price?.standard_price ?? null}
                      />

                      <Link
                        href={`/admin/books/${book.id}/history`}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                      >
                        View History
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredBooks.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-gray-500"
                  >
                    No books match your search or selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
