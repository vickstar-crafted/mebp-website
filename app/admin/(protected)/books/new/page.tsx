import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { getCategories } from "@/lib/services/admin-books";
import BookForm from "../BookForm";

export default async function NewBookPage() {
  const categories = await getCategories();

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/admin/books" className="text-sm font-medium text-green-700 hover:underline">
        ← Back to books
      </Link>
      <div className="mt-4">
        <PageHeader
          title="Add a book"
          description="You can set the price and stock count after the book is added."
        />
      </div>
      <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <BookForm categories={categories} />
      </div>
    </div>
  );
}
