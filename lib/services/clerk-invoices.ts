import "server-only";

import { requireClerk } from "@/lib/portal-auth";

// What the invoice clerk may see. Deliberately NO amount paid, balance,
// payment details, notes, reasons or who recorded anything.
export type ClerkInvoiceRow = {
  id: string;
  invoice_number: string | null;
  issued_at: string | null;
  order_reference: string;
  school_name: string | null;
  customer_name: string | null;
  total: number | string;
  kind: "cash" | "credit";
  print_count: number;
  last_printed_at: string | null;
};

export type ClerkInvoiceLine = {
  title: string;
  quantity: number;
  unit_price: number | string;
  amount: number | string;
};

export type ClerkInvoice = {
  id: string;
  invoice_number: string | null;
  issued_at: string | null;
  order_reference: string;
  school_name: string | null;
  customer_name: string | null;
  phone: string | null;
  location: string | null;
  kind: "cash" | "credit";
  due_date: string | null;
  lines: ClerkInvoiceLine[];
  subtotal: number | string;
  discount_percent: number | string;
  discount_amount: number | string;
  total: number | string;
  currency: string;
  print_count: number;
};

export const INVOICES_PER_PAGE = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Issued invoices for the clerk, newest first, with a simple search. */
export async function listClerkInvoices(search: string, page: number) {
  const { supabase } = await requireClerk();

  const safePage = Number.isInteger(page) && page > 0 && page < 5000 ? page : 1;
  const { data, error } = await supabase.rpc("clerk_list_invoices", {
    p_search: search.slice(0, 60),
    p_limit: INVOICES_PER_PAGE,
    p_offset: (safePage - 1) * INVOICES_PER_PAGE,
  });

  if (error) {
    console.error("clerk_list_invoices failed:", error.message);
    throw new Error("Unable to load invoices. Please try again.");
  }

  const result = data as { total: number; rows: ClerkInvoiceRow[] };
  return { total: Number(result.total) || 0, rows: result.rows ?? [], page: safePage };
}

/** One issued invoice, or null when it does not exist (or is void). */
export async function getClerkInvoice(id: string): Promise<ClerkInvoice | null> {
  const { supabase } = await requireClerk();
  if (!UUID.test(id)) return null;

  const { data, error } = await supabase.rpc("clerk_get_invoice", { p_receipt_id: id });

  if (error) {
    // "not found" (P0001) and "no access" (42501) both show as not found.
    if (error.code === "P0001" || error.code === "42501") return null;
    console.error("clerk_get_invoice failed:", error.message);
    throw new Error("Unable to load this invoice. Please try again.");
  }

  return data as ClerkInvoice;
}
