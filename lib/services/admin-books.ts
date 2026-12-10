import { requireAdmin } from "@/lib/admin-auth";

export type AdminBook = {
  id: number;
  title: string;
  slug: string | null;
  category_id: number | null;
  category_name: string | null;
  description: string | null;
  featured: boolean | null;
  in_stock: boolean | null;
  display_order: number | null;
  price: { standard_price: number | string; currency: string; updated_at: string } | null;
  stock: {
    quantity: number | null;
    low_stock_threshold: number;
    counted_at: string | null;
  } | null;
};

export async function getAdminBooks(): Promise<AdminBook[]> {
  const { supabase } = await requireAdmin();

  const [books, prices, stock] = await Promise.all([
    supabase
      .from("books")
      .select(
        "id, title, slug, category_id, category_name, description, featured, in_stock, display_order"
      )
      .order("display_order", { ascending: true })
      .order("title", { ascending: true }),
    supabase.from("book_prices").select("book_id, standard_price, currency, updated_at"),
    supabase
      .from("book_stock")
      .select("book_id, quantity, low_stock_threshold, counted_at"),
  ]);

  if (books.error) throw new Error(books.error.message);
  if (prices.error) throw new Error(prices.error.message);
  if (stock.error) throw new Error(stock.error.message);

  const priceMap = new Map((prices.data ?? []).map((p) => [p.book_id, p]));
  const stockMap = new Map((stock.data ?? []).map((s) => [s.book_id, s]));

  return (books.data ?? []).map((b) => {
    const p = priceMap.get(b.id);
    const s = stockMap.get(b.id);
    return {
      ...b,
      price: p
        ? { standard_price: p.standard_price, currency: p.currency, updated_at: p.updated_at }
        : null,
      stock: s
        ? {
            quantity: s.quantity,
            low_stock_threshold: s.low_stock_threshold,
            counted_at: s.counted_at,
          }
        : null,
    };
  });
}

export async function getAdminBook(id: number) {
  const books = await getAdminBooks();
  return books.find((b) => b.id === id) ?? null;
}

export async function getCategories() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getStockMovements(bookId: number) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("stock_movements")
    .select(
      "id, created_at, movement_type, quantity_before, quantity_after, quantity_change, reason, performed_by"
    )
    .eq("book_id", bookId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function stockState(book: AdminBook) {
  if (book.in_stock === false) return "unavailable" as const;
  if (!book.stock || book.stock.quantity === null) return "uncounted" as const;
  if (book.stock.quantity <= 0) return "unavailable" as const;
  if (book.stock.quantity <= book.stock.low_stock_threshold) return "low" as const;
  return "ok" as const;
}
