"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

// By hand the admin can only cancel an order or re-open one they cancelled.
// Processing and Completed are set by the system (the database enforces this).
const ALLOWED_STATUSES = ["Pending", "Cancelled"] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateSalesOrderStatusAction(
  orderId: string,
  status: string
) {
  const { supabase } = await requireAdmin();

  if (!UUID_PATTERN.test(orderId)) {
    return { success: false, message: "Invalid order ID." };
  }

  if (!ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])) {
    return {
      success: false,
      message:
        "You can only cancel an order or re-open one. Processing and Completed are set automatically.",
    };
  }

  const { data, error } = await supabase
    .from("sales_orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Sales order status update failed:", error.message);

    // P0001 is a rule message written for the admin (for example "Void the
    // receipts first"), so it is safe to show.
    return {
      success: false,
      message:
        error.code === "P0001"
          ? error.message
          : "Unable to update order status. Please try again.",
    };
  }

  if (!data) {
    return {
      success: false,
      message: "Order not found or you are not authorized to update it.",
    };
  }

  revalidatePath("/admin/sales-orders");
  revalidatePath(`/admin/sales-orders/${orderId}`);
  revalidatePath("/admin");

  return {
    success: true,
    message:
      status === "Cancelled"
        ? "The order has been cancelled."
        : "The order has been re-opened.",
  };
}

export type ApprovalState = { success: boolean; message: string };

export async function approveSalesOrderAction(
  _prev: ApprovalState,
  formData: FormData
): Promise<ApprovalState> {
  const { supabase } = await requireAdmin();
  const orderId = String(formData.get("orderId") ?? "").trim();

  if (!UUID_PATTERN.test(orderId)) {
    return { success: false, message: "Invalid order ID." };
  }

  const { error } = await supabase.rpc("admin_approve_sales_order", {
    p_order_id: orderId,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  revalidatePath("/admin/sales-orders", "layout");
  revalidatePath("/admin");
  return { success: true, message: "Order approved." };
}

export async function rejectSalesOrderAction(
  _prev: ApprovalState,
  formData: FormData
): Promise<ApprovalState> {
  const { supabase } = await requireAdmin();
  const orderId = String(formData.get("orderId") ?? "").trim();

  if (!UUID_PATTERN.test(orderId)) {
    return { success: false, message: "Invalid order ID." };
  }

  const { error } = await supabase.rpc("admin_reject_sales_order", {
    p_order_id: orderId,
    p_reason: String(formData.get("reason") ?? "").trim(),
  });

  if (error) {
    return { success: false, message: error.message };
  }

  revalidatePath("/admin/sales-orders", "layout");
  revalidatePath("/admin");
  return { success: true, message: "Order not approved. The staff member can see your reason." };
}
