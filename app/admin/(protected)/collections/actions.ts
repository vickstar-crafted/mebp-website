"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type CollectionActionState = { success: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function refresh(orderId: string) {
  revalidatePath("/admin/collections");
  revalidatePath("/admin/debtors");
  revalidatePath("/admin/sales-orders", "layout");
  revalidatePath("/admin");
  if (UUID.test(orderId)) revalidatePath(`/admin/sales-orders/${orderId}`);
}

export async function confirmCollection(
  _prev: CollectionActionState,
  formData: FormData
): Promise<CollectionActionState> {
  // Layouts do not protect actions: check the admin role here.
  const { supabase } = await requireAdmin();

  try {
    const id = text(formData, "collectionId");
    const receiptId = text(formData, "receiptId");
    if (!UUID.test(id)) throw new Error("Invalid payment.");
    if (!UUID.test(receiptId)) throw new Error("Choose the receipt this payment is for.");

    const { error } = await supabase.rpc("admin_confirm_collection", {
      p_collection_id: id,
      p_receipt_id: receiptId,
    });
    if (error) throw new Error(error.message);

    refresh(text(formData, "orderId"));
    return { success: true, message: "Payment confirmed and added to the receipt." };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Unable to confirm the payment.",
    };
  }
}

export async function rejectCollection(
  _prev: CollectionActionState,
  formData: FormData
): Promise<CollectionActionState> {
  const { supabase } = await requireAdmin();

  try {
    const id = text(formData, "collectionId");
    if (!UUID.test(id)) throw new Error("Invalid payment.");

    const { error } = await supabase.rpc("admin_reject_collection", {
      p_collection_id: id,
      p_reason: text(formData, "reason"),
    });
    if (error) throw new Error(error.message);

    refresh(text(formData, "orderId"));
    return { success: true, message: "Payment not accepted. The staff member can see your reason." };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Unable to reject the payment.",
    };
  }
}
