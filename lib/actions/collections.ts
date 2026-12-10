"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/portal-auth";

export type LogCollectionState = {
  success: boolean;
  message: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METHODS = ["cash", "bank_transfer", "cheque"] as const;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

/**
 * Staff only (agents pay in person and the office records it). The database
 * function checks the role and that the order is theirs and approved again.
 */
export async function logCollectionAction(
  _prev: LogCollectionState,
  formData: FormData
): Promise<LogCollectionState> {
  const { supabase } = await requireStaff();

  const orderId = text(formData, "orderId");
  const method = text(formData, "method");
  const amountRaw = text(formData, "amount").replace(/,/g, "");
  const reference = text(formData, "reference");
  const note = text(formData, "note");
  const dateRaw = text(formData, "collectedOn");

  if (!UUID.test(orderId)) {
    return { success: false, message: "Invalid order." };
  }
  if (!METHODS.includes(method as (typeof METHODS)[number])) {
    return { success: false, message: "Choose cash, bank transfer or cheque." };
  }
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(amountRaw) || Number(amountRaw) <= 0) {
    return {
      success: false,
      message: "Enter the amount you collected, in naira, for example 15000.",
    };
  }
  if (method !== "cash" && reference.length < 3) {
    return {
      success: false,
      message:
        method === "cheque"
          ? "Enter the cheque number."
          : "Enter the transfer reference.",
    };
  }
  if (reference.length > 100 || note.length > 500) {
    return { success: false, message: "The reference or note is too long." };
  }

  let collectedAt: string | null = null;
  if (dateRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      return { success: false, message: "Enter a valid date." };
    }
    const parsed = new Date(`${dateRaw}T12:00:00+01:00`);
    if (Number.isNaN(parsed.getTime())) {
      return { success: false, message: "Enter a valid date." };
    }
    collectedAt = parsed.toISOString();
  }

  const { error } = await supabase.rpc("staff_log_collection", {
    p_order_id: orderId,
    p_amount: Number(amountRaw),
    p_method: method,
    p_reference: reference || null,
    p_note: note || null,
    p_collected_at: collectedAt,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  revalidatePath(`/staff/orders/${orderId}`);
  return {
    success: true,
    message:
      "Payment recorded. The office will check it and confirm it before it counts.",
  };
}
