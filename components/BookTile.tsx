import Link from "next/link";

import BookCover from "@/components/BookCover";

type TileBook = {
  slug: string;
  title: string;
  category_name?: string | null;
  in_stock?: boolean | null;
};

/**
 * Compact book card used for "featured" and "related" rows.
 * The whole tile is one link to the book page.
 */
export default function BookTile({ book }: { book: TileBook }) {
  return (
    <Link
      href={`/books/${book.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-green-300 hover:shadow-md"
    >
      <BookCover
        slug={book.slug}
        title={book.title}
        sizes="(min-width: 1024px) 22vw, 46vw"
      />

      <div className="border-t border-gray-100 p-4">
        {book.category_name && (
          <p className="text-xs font-medium text-green-700">
            {book.category_name}
          </p>
        )}

        <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-gray-900">
          {book.title}
        </h3>

        {book.in_stock === false && (
          <p className="mt-2 text-xs font-medium text-red-600">
            Out of stock
          </p>
        )}
      </div>
    </Link>
  );
}
