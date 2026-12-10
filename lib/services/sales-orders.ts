import "server-only";

import { requireRole } from "@/lib/portal-auth";
import { requireAdmin } from "@/lib/admin-auth";
import { createClient } from "@/lib/supabase-server";

export type OrderRole = "staff" | "agent";

export type SalesOrderSummary = {
  id: string;
  order_reference: string;
  school_name: string;
  phone: string | null;
  location: string | null;
  status: string;
  total_books: number;
  total_copies: number;
  created_at: string;
  approved_at: string | null;
  rejection_reason: string | null;
};

export type SalesOrderItem = {
  id: number;
  quantity: number;
  title: string;
  category: string | null;
};

export type SalesOrderDetail = SalesOrderSummary & {
  notes: string | null;
  created_by: string;
  created_by_role: string;
  items: SalesOrderItem[];
};

export type OrderableBook = {
  id: number;
  title: string;
  category: string | null;
};

const SUMMARY_COLUMNS =
  "id, order_reference, school_name, phone, location, status, total_books, total_copies, created_at, approved_at, rejection_reason";

/**
 * Resolves the signed-in staff member or agent for server actions.
 * Returns null instead of redirecting so the action can show a message.
 */
export async function getOrderingUser() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (
    !profile ||
    profile.is_active !== true ||
    (profile.role !== "staff" && profile.role !== "agent")
  ) {
    return null;
  }

  return { supabase, user, role: profile.role as OrderRole };
}

// =========================================================
// STAFF AND AGENT
// =========================================================

export async function getOrderableBooks(
  role: OrderRole
): Promise<OrderableBook[]> {
  const { supabase } = await requireRole(role);

  const { data, error } = await supabase
    .from("books")
    .select("id, title, category_name, in_stock, display_order")
    .order("display_order", { ascending: true, nullsFirst: false })
    .order("title", { ascending: true });

  if (error) {
    console.error("Unable to load the book list.", error.message);
    throw new Error("Unable to load the book list.");
  }

  return (data ?? [])
    .filter((book) => book.in_stock !== false)
    .map((book) => ({
      id: book.id as number,
      title: book.title as string,
      category: (book.category_name as string | null) ?? null,
    }));
}

export async function getMyOrders(
  role: OrderRole
): Promise<SalesOrderSummary[]> {
  const { supabase, user } = await requireRole(role);

  const { data, error } = await supabase
    .from("sales_orders")
    .select(SUMMARY_COLUMNS)
    .eq("created_by", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Unable to load your orders.", error.message);
    throw new Error("Unable to load your orders.");
  }

  return (data ?? []) as SalesOrderSummary[];
}

export async function getMyOrderOverview(role: OrderRole) {
  const orders = await getMyOrders(role);

  return {
    total: orders.length,
    pending: orders.filter((order) => order.status === "Pending").length,
    copies: orders.reduce((sum, order) => sum + order.total_copies, 0),
    recent: orders.slice(0, 5),
  };
}

export async function getMyOrderById(
  role: OrderRole,
  id: string
): Promise<SalesOrderDetail | null> {
  const { supabase, user } = await requireRole(role);

  if (!isUuid(id)) {
    return null;
  }

  const { data: order, error } = await supabase
    .from("sales_orders")
    .select(`${SUMMARY_COLUMNS}, notes, created_by, created_by_role`)
    .eq("id", id)
    .eq("created_by", user.id)
    .maybeSingle();

  if (error) {
    console.error("Unable to load this order.", error.message);
    throw new Error("Unable to load this order.");
  }

  if (!order) {
    return null;
  }

  return {
    ...(order as Omit<SalesOrderDetail, "items">),
    items: await loadItems(supabase, id),
  };
}

// =========================================================
// ADMIN
// =========================================================

export async function getAllSalesOrders() {
  const { supabase } = await requireAdmin();

  const { data, error } = await supabase
    .from("sales_orders")
    .select(`${SUMMARY_COLUMNS}, created_by, created_by_role`)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Unable to load staff and agent orders.", error.message);
    throw new Error("Unable to load staff and agent orders.");
  }

  const orders = (data ?? []) as (SalesOrderSummary & {
    created_by: string;
    created_by_role: string;
  })[];

  const names = await loadProfileNames(
    supabase,
    orders.map((order) => order.created_by)
  );

  return orders.map((order) => ({
    ...order,
    created_by_name: names.get(order.created_by) ?? "Unknown user",
  }));
}

export async function getSalesOrderForAdmin(id: string) {
  const { supabase } = await requireAdmin();

  if (!isUuid(id)) {
    return null;
  }

  const { data: order, error } = await supabase
    .from("sales_orders")
    .select(`${SUMMARY_COLUMNS}, notes, created_by, created_by_role`)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Unable to load this order.", error.message);
    throw new Error("Unable to load this order.");
  }

  if (!order) {
    return null;
  }

  const detail = order as Omit<SalesOrderDetail, "items">;
  const names = await loadProfileNames(supabase, [detail.created_by]);

  return {
    ...detail,
    created_by_name: names.get(detail.created_by) ?? "Unknown user",
    items: await loadItems(supabase, id),
  };
}

export async function getSalesOrderCounts() {
  const { supabase } = await requireAdmin();

  const { data, error } = await supabase
    .from("sales_orders")
    .select("status");

  if (error) {
    console.error("Unable to load staff and agent order totals.", error.message);
    throw new Error("Unable to load staff and agent order totals.");
  }

  const rows = data ?? [];

  return {
    total: rows.length,
    pending: rows.filter((row) => row.status === "Pending").length,
  };
}

// =========================================================
// HELPERS
// =========================================================

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

async function loadItems(
  supabase: SupabaseClient,
  orderId: string
): Promise<SalesOrderItem[]> {
  const { data: items, error } = await supabase
    .from("sales_order_items")
    .select("id, book_id, quantity")
    .eq("order_id", orderId)
    .order("id", { ascending: true });

  if (error) {
    console.error("Unable to load the books on this order.", error.message);
    throw new Error("Unable to load the books on this order.");
  }

  if (!items || items.length === 0) {
    return [];
  }

  const { data: books, error: booksError } = await supabase
    .from("books")
    .select("id, title, category_name")
    .in(
      "id",
      items.map((item) => item.book_id)
    );

  if (booksError) {
    console.error("Unable to load the books on this order.", booksError.message);
    throw new Error("Unable to load the books on this order.");
  }

  const lookup = new Map((books ?? []).map((book) => [book.id, book]));

  return items.map((item) => {
    const book = lookup.get(item.book_id);

    return {
      id: item.id as number,
      quantity: item.quantity as number,
      title: (book?.title as string | undefined) ?? `Book #${item.book_id}`,
      category: (book?.category_name as string | null | undefined) ?? null,
    };
  });
}

async function loadProfileNames(
  supabase: SupabaseClient,
  ids: string[]
) {
  const unique = [...new Set(ids)];
  const names = new Map<string, string>();

  if (unique.length === 0) {
    return names;
  }

  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", unique);

  for (const profile of data ?? []) {
    names.set(
      profile.id as string,
      (profile.full_name as string | null) ||
        (profile.email as string | null) ||
        "Unknown user"
    );
  }

  return names;
}
