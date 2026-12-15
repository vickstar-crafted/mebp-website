import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import type { ClerkInvoice } from "@/lib/services/clerk-invoices";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ADMIN_INVOICES_PER_PAGE = 20;

export type AdminInvoiceRow = {
  id: string;
  invoice_number: string | null;
  issued_at: string | null;
  school_name: string | null;
  customer_name: string | null;
  total: number | string;
  kind: "cash" | "credit";
  print_count: number;
  last_printed_at: string | null;
  last_printed_by: string | null;
};

export type PrintEntry = {
  id: string;
  receipt_id: string;
  printed_by_name: string | null;
  printed_at: string;
  invoice_number?: string | null;
  school_name?: string | null;
};

/** Keeps letters, numbers and a few safe symbols so a search cannot change the query. */
function cleanSearch(value: string) {
  return value.replace(/[^\p{L}\p{N} .\-_/]/gu, "").trim().slice(0, 60);
}

function paidByReceipt(rows: { receipt_id: string; amount: number | string }[]) {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.receipt_id, (map.get(row.receipt_id) ?? 0) + Number(row.amount));
  }
  return map;
}

/** Issued invoices with how often each was printed, for the admin. */
export async function listAdminInvoices(search: string, page: number) {
  const { supabase } = await requireAdmin();
  const q = cleanSearch(search);
  const safePage = Number.isInteger(page) && page > 0 && page < 5000 ? page : 1;
  const from = (safePage - 1) * ADMIN_INVOICES_PER_PAGE;

  let query = supabase
    .from("receipts")
    .select("id, receipt_number, issued_at, school_name, customer_name, total", { count: "exact" })
    .eq("status", "issued");

  if (q) {
    const pattern = `%${q}%`;
    query = query.or(
      `receipt_number.ilike.${pattern},school_name.ilike.${pattern},customer_name.ilike.${pattern},order_reference.ilike.${pattern}`
    );
  }

  const { data, error, count } = await query
    .order("issued_at", { ascending: false, nullsFirst: false })
    .range(from, from + ADMIN_INVOICES_PER_PAGE - 1);
  if (error) throw new Error("Unable to load invoices.");

  const receipts = data ?? [];
  const ids = receipts.map((r) => r.id);
  let prints: PrintEntry[] = [];
  let paid = new Map<string, number>();

  if (ids.length > 0) {
    const [printRes, payRes] = await Promise.all([
      supabase
        .from("invoice_prints")
        .select("id, receipt_id, printed_by_name, printed_at")
        .in("receipt_id", ids)
        .order("printed_at", { ascending: false }),
      supabase.from("payments").select("receipt_id, amount").in("receipt_id", ids).is("reversed_at", null),
    ]);
    if (printRes.error || payRes.error) throw new Error("Unable to load invoices.");
    prints = (printRes.data ?? []) as PrintEntry[];
    paid = paidByReceipt((payRes.data ?? []) as { receipt_id: string; amount: number | string }[]);
  }

  const rows: AdminInvoiceRow[] = receipts.map((r) => {
    const mine = prints.filter((p) => p.receipt_id === r.id);
    return {
      id: r.id,
      invoice_number: r.receipt_number,
      issued_at: r.issued_at,
      school_name: r.school_name,
      customer_name: r.customer_name,
      total: r.total,
      kind: (paid.get(r.id) ?? 0) >= Number(r.total) ? "cash" : "credit",
      print_count: mine.length,
      last_printed_at: mine[0]?.printed_at ?? null,
      last_printed_by: mine[0]?.printed_by_name ?? null,
    };
  });

  return { rows, total: count ?? 0, page: safePage, q };
}

/** The most recent prints across all invoices. */
export async function listRecentPrints(limit = 30): Promise<PrintEntry[]> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("invoice_prints")
    .select("id, receipt_id, printed_by_name, printed_at")
    .order("printed_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Unable to load the print history.");

  const prints = (data ?? []) as PrintEntry[];
  const ids = [...new Set(prints.map((p) => p.receipt_id))];
  if (ids.length === 0) return prints;

  const { data: receipts, error: receiptError } = await supabase
    .from("receipts")
    .select("id, receipt_number, school_name, customer_name")
    .in("id", ids);
  if (receiptError) throw new Error("Unable to load the print history.");

  const byId = new Map((receipts ?? []).map((r) => [r.id, r]));
  return prints.map((p) => ({
    ...p,
    invoice_number: byId.get(p.receipt_id)?.receipt_number ?? null,
    school_name: byId.get(p.receipt_id)?.school_name || byId.get(p.receipt_id)?.customer_name || null,
  }));
}

/** One invoice exactly as the clerk prints it, plus its print history. */
export async function getAdminInvoice(id: string) {
  const { supabase } = await requireAdmin();
  if (!UUID.test(id)) return null;

  const { data: r, error } = await supabase
    .from("receipts")
    .select(
      "id, receipt_number, issued_at, order_reference, school_name, customer_name, phone, location, payment_due_date, subtotal, discount_percent, discount_amount, total, currency"
    )
    .eq("id", id)
    .eq("status", "issued")
    .maybeSingle();
  if (error) throw new Error("Unable to load this invoice.");
  if (!r) return null;

  const [lines, payments, prints] = await Promise.all([
    supabase
      .from("receipt_lines")
      .select("title, quantity_supplied, unit_price, line_total, position, id")
      .eq("receipt_id", id)
      .gt("quantity_supplied", 0)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("payments").select("receipt_id, amount").eq("receipt_id", id).is("reversed_at", null),
    supabase
      .from("invoice_prints")
      .select("id, receipt_id, printed_by_name, printed_at")
      .eq("receipt_id", id)
      .order("printed_at", { ascending: false }),
  ]);
  if (lines.error || payments.error || prints.error) throw new Error("Unable to load this invoice.");

  const paid = (payments.data ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
  const kind: "cash" | "credit" = paid >= Number(r.total) ? "cash" : "credit";
  const printList = (prints.data ?? []) as PrintEntry[];

  const invoice: ClerkInvoice = {
    id: r.id,
    invoice_number: r.receipt_number,
    issued_at: r.issued_at,
    order_reference: r.order_reference,
    school_name: r.school_name,
    customer_name: r.customer_name,
    phone: r.phone,
    location: r.location,
    kind,
    due_date: kind === "credit" ? r.payment_due_date : null,
    lines: (lines.data ?? []).map((l) => ({
      title: l.title,
      quantity: l.quantity_supplied,
      unit_price: l.unit_price,
      amount: l.line_total,
    })),
    subtotal: r.subtotal,
    discount_percent: r.discount_percent,
    discount_amount: r.discount_amount,
    total: r.total,
    currency: r.currency,
    print_count: printList.length,
  };

  return { invoice, prints: printList };
}
