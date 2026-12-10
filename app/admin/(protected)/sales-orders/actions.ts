"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

const ALLOWED_STATUSES = [
  "Pending",
  "Processing",
  "Completed",
  "Cancelled",
] as const;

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
    return { success: false, message: "Invalid order status." };
  }

  const { data, error } = await supabase
    .from("sales_orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Sales order status update failed:", error.message);

    return {
      success: false,
      message: "Unable to update order status. Please try again.",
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

  return { success: true, message: "Order status updated successfully." };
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
