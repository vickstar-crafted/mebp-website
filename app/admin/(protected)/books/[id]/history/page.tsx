
import Link from "next/link";
import { notFound } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/admin-auth";
import { getBookPriceHistory } from "@/lib/services/book-pricing";

type Props = {
  params: Promise<{
    id: string;
  }>;
};

function formatPrice(
  price: number | string | null,
  currency: string
) {
  if (price === null) {
    return "First price configuration";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(price));
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(date));
}

export default async function BookPriceHistoryPage({
  params,
}: Props) {
  const { id } = await params;
  const bookId = Number(id);

  if (
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(bookId)
  ) {
    notFound();
  }

  const { supabase } = await requireAdmin();

  const { data: book, error: bookError } = await supabase
    .from("books")
    .select("id, title, category_name")
    .eq("id", bookId)
    .maybeSingle();

  if (bookError) {
    throw new Error("Unable to retrieve book information.");
  }

  if (!book) {
    notFound();
  }

  const history = await getBookPriceHistory(bookId);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/admin/books"
          className="text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          ← Back to Books
        </Link>

        <div className="mt-4">
          <PageHeader
            title="Price History"
            description="Review the complete standard pricing history for this book."
          />
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <p className="text-sm text-gray-500">Selected Book</p>

        <h2 className="mt-2 text-lg font-semibold text-gray-900">
          {book.title}
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          {book.category_name ?? "Uncategorised"}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold">Pricing Audit Trail</h2>

          <p className="mt-1 text-sm text-gray-500">
            {history.length} price change
            {history.length === 1 ? "" : "s"} recorded
          </p>
        </div>

        {history.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="font-medium text-gray-900">
              No price history available
            </p>

            <p className="mt-2 text-sm text-gray-500">
              Price changes for this book will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-5 py-3 font-medium">Previous Price</th>
                  <th className="px-5 py-3 font-medium">New Price</th>
                  <th className="px-5 py-3 font-medium">Reason</th>
                  <th className="px-5 py-3 font-medium">Administrator</th>
                  <th className="px-5 py-3 font-medium">Date & Time</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {history.map((record) => (
                  <tr key={record.id}>
                    <td className="px-5 py-4 text-gray-600">
                      {formatPrice(
                        record.previous_price,
                        record.currency
                      )}
                    </td>

                    <td className="px-5 py-4 font-semibold text-gray-900">
                      {formatPrice(
                        record.new_price,
                        record.currency
                      )}
                    </td>

                    <td className="max-w-xs px-5 py-4 text-gray-600">
                      {record.change_reason}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">
                        {record.administrator.full_name ??
                          "Unnamed administrator"}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {record.administrator.email ?? "No email available"}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                      {formatDate(record.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
