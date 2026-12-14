"use server";

import { requireClerk } from "@/lib/portal-auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PrintResult =
  | { ok: true; count: number }
  | { ok: false; message: string };

/** Counts one print of an invoice (who and when). Clerk only. */
export async function recordInvoicePrint(invoiceId: string): Promise<PrintResult> {
  const { supabase } = await requireClerk();

  if (typeof invoiceId !== "string" || !UUID.test(invoiceId)) {
    return { ok: false, message: "That invoice was not found." };
  }

  const { data, error } = await supabase.rpc("clerk_record_print", {
    p_receipt_id: invoiceId,
  });

  if (error) {
    // The database messages for the clerk are written in plain words.
    if (error.code === "P0001") return { ok: false, message: error.message };
    console.error("clerk_record_print failed:", error.message);
    return { ok: false, message: "Could not record the print. Please try again." };
  }

  return { ok: true, count: Number(data) || 1 };
}
