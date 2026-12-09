
import PageHeader from "@/components/ui/PageHeader";
import { getBooksForPricing } from "@/lib/services/book-pricing";
import BookCatalogue from "./BookCatalogue";

export default async function AdminBooksPage() {
  const books = await getBooksForPricing();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Book Management"
        description="Manage your book catalogue and standard pricing."
      />

      <BookCatalogue books={books} />
    </div>
  );
}
