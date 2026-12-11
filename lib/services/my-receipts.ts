import "server-only";

import { requireRole } from "@/lib/portal-auth";

export type FinalReceiptLine = {
  title: string;
  quantity: number;
  unit_price: number | string;
  amount: number | string;
};

export type FinalReceiptPayment = {
  date: string;
  method: string;
  amount: number | string;
};

// What a staff member or agent may see of their own completed order.
// It deliberately has no discount, subtotal, notes or payment references.
export type FinalReceipt = {
  receipt_number: string | null;
  issued_at: string | null;
  order_reference: string;
  school_name: string | null;
  customer_name: string | null;
  phone: string | null;
  location: string | null;
  lines: FinalReceiptLine[];
  total: number | string;
  paid: number | string;
  balance: number | string;
  payments: FinalReceiptPayment[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Receipts of the signed-in staff member's or agent's own Completed order.
 * The database function checks the role, the owner and the status again, so
 * this only returns data for an order that is delivered and paid in full.
 * Returns null when there is nothing to show.
 */
export async function getMyFinalReceipts(
  role: "staff" | "agent",
  orderId: string
): Promise<FinalReceipt[] | null> {
  const { supabase } = await requireRole(role);

  if (!UUID.test(orderId)) {
    return null;
  }

  const { data, error } = await supabase.rpc("my_final_receipts", {
    p_order_id: orderId,
  });

  if (error) {
    // P0001 is a rule from the function ("not found", "not completed yet").
    if (error.code === "P0001" || error.code === "42501") {
      return null;
    }
    console.error("Unable to load the final receipt.", error.code, error.message);
    throw new Error("Unable to load the final receipt.");
  }

  const receipts = (data ?? []) as FinalReceipt[];
  return receipts.length > 0 ? receipts : null;
}
