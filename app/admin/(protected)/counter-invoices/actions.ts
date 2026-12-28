"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type CounterReviewState = { success: boolean; message: string };

const NUMBER = /^MEBP-CI-\d{8}-\d{16}$/;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

/** Accept or reject a flagged counter invoice. The database checks the admin role again. */
export async function reviewCounterInvoice(
  _prev: CounterReviewState,
  formData: FormData
): Promise<CounterReviewState> {
  // Layouts do not protect actions: check the admin role here.
  const { supabase } = await requireAdmin();

  const number = text(formData, "number");
  const decision = text(formData, "decision");
  const note = text(formData, "note");

  if (!NUMBER.test(number)) return { success: false, message: "Invalid invoice number." };
  if (decision !== "accepted" && decision !== "rejected") {
    return { success: false, message: "Choose accept or reject." };
  }
  if (note.length < 3) return { success: false, message: "Write a short note about your decision." };
  if (note.length > 300) return { success: false, message: "The note is too long." };

  const { error } = await supabase.rpc("admin_review_offline_invoice", {
    p_number: number,
    p_decision: decision,
    p_note: note,
  });
  if (error) {
    return {
      success: false,
      message: error.code === "P0001" ? error.message : "Unable to save your decision. Try again.",
    };
  }

  revalidatePath("/admin/counter-invoices");
  revalidatePath("/admin", "layout");
  return {
    success: true,
    message: decision === "accepted" ? "Accepted." : "Rejected. Your note is saved.",
  };
}
