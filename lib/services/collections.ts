import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import { requireRole } from "@/lib/portal-auth";

export type CollectionMethod = "cash" | "bank_transfer" | "cheque";
export type CollectionStatus = "pending" | "confirmed" | "rejected";

export type CollectionRow = {
  id: string;
  sales_order_id: string;
  collected_by: string;
  amount: number | string;
  method: CollectionMethod;
  reference: string | null;
  note: string | null;
  collected_at: string;
  status: CollectionStatus;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type OpenReceipt = {
  id: string;
  receipt_number: string | null;
  balance: number;
};

export type AdminCollection = CollectionRow & {
  staff_name: string;
  order_reference: string;
  school_name: string;
  receipts: OpenReceipt[];
};

const COLUMNS =
  "id, sales_order_id, collected_by, amount, method, reference, note, collected_at, status, reject_reason, created_at, reviewed_at";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The payments the signed-in staff member logged on one of their orders. */
export async function getMyCollections(orderId: string): Promise<CollectionRow[]> {
  const { supabase, user } = await requireRole("staff");
  if (!UUID.test(orderId)) return [];

  const { data, error } = await supabase
    .from("payment_collections")
    .select(COLUMNS)
    .eq("sales_order_id", orderId)
    .eq("collected_by", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Unable to load collected payments.", error.message);
    throw new Error("Unable to load your recorded payments.");
  }

  return (data ?? []) as CollectionRow[];
}

/** Admin view: collected payments with the staff name and the receipts they could go on. */
export async function getAdminCollections(options: {
  orderId?: string;
  status?: CollectionStatus;
  limit?: number;
}): Promise<AdminCollection[]> {
  const { supabase } = await requireAdmin();

  let query = supabase
    .from("payment_collections")
    .select(COLUMNS)
    .order("created_at", { ascending: options.status === "pending" })
    .limit(options.limit ?? 100);

  if (options.orderId) {
    if (!UUID.test(options.orderId)) return [];
    query = query.eq("sales_order_id", options.orderId);
  }
  if (options.status) query = query.eq("status", options.status);

  const { data, error } = await query;
  if (error) {
    console.error("Unable to load collected payments.", error.message);
    throw new Error("Unable to load collected payments.");
  }

  const rows = (data ?? []) as CollectionRow[];
  if (rows.length === 0) return [];

  const orderIds = [...new Set(rows.map((r) => r.sales_order_id))];
  const staffIds = [...new Set(rows.map((r) => r.collected_by))];

  const [orders, staff, receipts] = await Promise.all([
    supabase.from("sales_orders").select("id, order_reference, school_name").in("id", orderIds),
    supabase.from("profiles").select("id, full_name, email").in("id", staffIds),
    supabase
      .from("receipts")
      .select("id, receipt_number, total, sales_order_id")
      .in("sales_order_id", orderIds)
      .eq("status", "issued")
      .order("issued_at", { ascending: true }),
  ]);

  if (orders.error) throw new Error(orders.error.message);
  if (staff.error) throw new Error(staff.error.message);
  if (receipts.error) throw new Error(receipts.error.message);

  const receiptIds = (receipts.data ?? []).map((r) => r.id);
  const paidByReceipt = new Map<string, number>();
  if (receiptIds.length > 0) {
    const { data: pays, error: payError } = await supabase
      .from("payments")
      .select("receipt_id, amount")
      .in("receipt_id", receiptIds)
      .is("reversed_at", null);
    if (payError) throw new Error(payError.message);
    for (const p of pays ?? []) {
      paidByReceipt.set(p.receipt_id, (paidByReceipt.get(p.receipt_id) ?? 0) + Number(p.amount));
    }
  }

  const orderMap = new Map((orders.data ?? []).map((o) => [o.id, o]));
  const staffMap = new Map(
    (staff.data ?? []).map((p) => [p.id, p.full_name?.trim() || p.email || "Staff"])
  );

  return rows.map((row) => {
    const order = orderMap.get(row.sales_order_id);
    const open = (receipts.data ?? [])
      .filter((r) => r.sales_order_id === row.sales_order_id)
      .map((r) => ({
        id: r.id,
        receipt_number: r.receipt_number,
        balance: Number(r.total) - (paidByReceipt.get(r.id) ?? 0),
      }))
      .filter((r) => r.balance > 0);

    return {
      ...row,
      staff_name: staffMap.get(row.collected_by) ?? "Staff",
      order_reference: order?.order_reference ?? "Unknown order",
      school_name: order?.school_name ?? "Unknown",
      receipts: open,
    };
  });
}

export type DebtorRow = {
  debtor_name: string;
  debtor_source: string;
  receipts_count: number;
  total_billed: number | string;
  total_paid: number | string;
  balance_owed: number | string;
  oldest_issued_at: string | null;
  next_due_date: string | null;
  overdue_amount: number | string;
};

export async function getDebtors(): Promise<DebtorRow[]> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_debtors");
  if (error) {
    console.error("Unable to load debtors.", error.message);
    throw new Error("Unable to load the list of unpaid balances.");
  }
  return (data ?? []) as DebtorRow[];
}
