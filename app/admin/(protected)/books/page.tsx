
import PageHeader from "@/components/ui/PageHeader";
import { getAdminBooks } from "@/lib/services/admin-books";
import BookCatalogue from "./BookCatalogue";
import CoverOptimiser from "./CoverOptimiser";
import { getCoverStatus } from "@/lib/covers";

export default async function AdminBooksPage() {
  const books = await getAdminBooks();
  const coverStatus = await getCoverStatus().catch(() => null);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Book Management"
        description="Add books, set prices, count stock and mark books out of stock."
      />

      {coverStatus && (
        <CoverOptimiser
          largeCount={coverStatus.largeCount}
          largeBytes={coverStatus.largeBytes}
        />
      )}

      <BookCatalogue books={books} />
    </div>
  );
}
