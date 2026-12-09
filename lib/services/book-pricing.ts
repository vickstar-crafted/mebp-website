
import { requireAdmin } from "@/lib/admin-auth";

export async function getBooksForPricing() {
  const { supabase } = await requireAdmin();

  const [booksResult, pricesResult] = await Promise.all([
    supabase
      .from("books")
      .select(`
        id,
        title,
        category_name,
        in_stock,
        display_order
      `)
      .order("display_order", { ascending: true })
      .order("title", { ascending: true }),

    supabase
      .from("book_prices")
      .select(`
        book_id,
        standard_price,
        currency,
        updated_at
      `),
  ]);

  if (booksResult.error) {
    throw new Error(booksResult.error.message);
  }

  if (pricesResult.error) {
    throw new Error(pricesResult.error.message);
  }

  const pricesByBookId = new Map(
    (pricesResult.data ?? []).map((price) => [
      price.book_id,
      {
        standard_price: price.standard_price,
        currency: price.currency,
        updated_at: price.updated_at,
      },
    ])
  );

  return (booksResult.data ?? []).map((book) => ({
    ...book,
    price: pricesByBookId.get(book.id) ?? null,
  }));
}

export async function getBookPriceHistory(bookId: number) {
  const { supabase } = await requireAdmin();

  if (!Number.isSafeInteger(bookId) || bookId <= 0) {
    throw new Error("Invalid book ID.");
  }

  const { data: history, error: historyError } = await supabase
    .from("book_price_history")
    .select(`
      id,
      book_id,
      previous_price,
      new_price,
      currency,
      change_reason,
      changed_by,
      created_at
    `)
    .eq("book_id", bookId)
    .order("created_at", { ascending: false });

  if (historyError) {
    throw new Error(historyError.message);
  }

  if (!history || history.length === 0) {
    return [];
  }

  const adminIds = Array.from(
    new Set(history.map((record) => record.changed_by))
  );

  const { data: admins, error: adminsError } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", adminIds);

  if (adminsError) {
    throw new Error(adminsError.message);
  }

  const adminsById = new Map(
    (admins ?? []).map((admin) => [
      admin.id,
      {
        full_name: admin.full_name,
        email: admin.email,
      },
    ])
  );

  return history.map((record) => ({
    ...record,
    administrator: adminsById.get(record.changed_by) ?? {
      full_name: "Unknown administrator",
      email: null,
    },
  }));
}
