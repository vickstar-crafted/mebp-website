import Link from "next/link";
import { notFound } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import {
  getAdminBook,
  getCategories,
  getStockMovements,
  stockState,
} from "@/lib/services/admin-books";
import BookForm from "../../BookForm";
import StockForm from "../../StockForm";
import DeleteBookForm from "../../DeleteBookForm";
import { setAvailability } from "../../manage-actions";

const MOVEMENT_LABEL: Record<string, string> = {
  count: "Counted",
  adjustment: "Adjusted",
  supply: "Supplied on a receipt",
  supply_reversed: "Receipt voided",
};

export default async function EditBookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { id } = await params;
  const { created } = await searchParams;
  const bookId = Number(id);
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(bookId)) notFound();

  const [book, categories, movements] = await Promise.all([
    getAdminBook(bookId),
    getCategories(),
    getStockMovements(bookId),
  ]);
  if (!book) notFound();

  const state = stockState(book);
  const available = book.in_stock !== false;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/admin/books" className="text-sm font-medium text-green-700 hover:underline">
          ← Back to books
        </Link>
        <div className="mt-4">
          <PageHeader title={book.title} description={book.category_name ?? "Uncategorised"} />
        </div>
        {created && (
          <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
            Book added. Set its price on the books list, and count its stock below.
          </p>
        )}
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold">Availability</h2>
        <p className="mt-1 text-sm text-gray-600">
          {available
            ? "This book can be ordered on the website and by staff and agents."
            : "This book is marked out of stock everywhere. Nobody can order it."}
        </p>
        <form action={setAvailability} className="mt-4">
          <input type="hidden" name="bookId" value={book.id} />
          <input type="hidden" name="inStock" value={available ? "false" : "true"} />
          <button type="submit"
            className={`w-full rounded-lg px-5 py-3 text-sm font-semibold sm:w-auto ${available ? "border border-red-300 text-red-700 hover:bg-red-50" : "bg-green-700 text-white hover:bg-green-800"}`}>
            {available ? "Mark out of stock" : "Mark back in stock"}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold">Stock</h2>
        <p className="mt-1 text-sm text-gray-600">
          {state === "uncounted" && "Not counted yet. Enter the number of copies you have."}
          {state === "unavailable" && "None left, or marked unavailable."}
          {state === "low" && `Low stock: ${book.stock?.quantity} copies left.`}
          {state === "ok" && `${book.stock?.quantity} copies in stock.`}
          {book.stock?.counted_at &&
            ` Last counted ${new Date(book.stock.counted_at).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" })}.`}
        </p>
        <div className="mt-4">
          <StockForm
            bookId={book.id}
            quantity={book.stock?.quantity ?? null}
            threshold={book.stock?.low_stock_threshold ?? 10}
          />
        </div>

        {movements.length > 0 && (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-gray-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">When</th>
                  <th className="py-2 pr-4 font-medium">What</th>
                  <th className="py-2 pr-4 font-medium">Change</th>
                  <th className="py-2 font-medium">Now</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 pr-4 whitespace-nowrap text-gray-600">
                      {new Date(m.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-2 pr-4">
                      {MOVEMENT_LABEL[m.movement_type] ?? m.movement_type}
                      {m.reason && <span className="block text-xs text-gray-500">{m.reason}</span>}
                    </td>
                    <td className="py-2 pr-4">
                      {m.quantity_change === null ? "—" : m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                    </td>
                    <td className="py-2">{m.quantity_after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="mb-4 font-semibold">Book details</h2>
        <BookForm categories={categories} book={book} />
      </section>

      <section className="rounded-xl border border-red-200 bg-white p-5 sm:p-6">
        <h2 className="mb-4 font-semibold text-red-700">Delete book</h2>
        <DeleteBookForm bookId={book.id} />
      </section>
    </div>
  );
}
