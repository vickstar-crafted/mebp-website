import { requireAdmin } from "@/lib/admin-auth";

export type ReceiptStatus = "draft" | "issued" | "void";

export type ReceiptRow = {
  id: string;
  receipt_number: string | null;
  status: ReceiptStatus;
  order_source: "website" | "team";
  enquiry_id: number | null;
  sales_order_id: string | null;
  order_reference: string;
  customer_name: string | null;
  school_name: string | null;
  phone: string | null;
  location: string | null;
  recorded_by_name: string | null;
  recorded_by_role: string;
  default_discount_percent: number | string;
  discount_percent: number | string;
  discount_reason: string | null;
  subtotal: number | string;
  discount_amount: number | string;
  total: number | string;
  notes: string | null;
  created_at: string;
  issued_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  payment_due_date: string | null;
};

export type ReceiptLine = {
  id: number;
  position: number;
  book_id: number | null;
  title: string;
  quantity_ordered: number;
  quantity_remaining: number;
  quantity_supplied: number;
  standard_price: number | string | null;
  unit_price: number | string;
  line_total: number | string;
};

export type PaymentRow = {
  id: string;
  amount: number | string;
  method: "cash" | "pos" | "bank_transfer" | "cheque" | "paystack" | "other";
  reference: string | null;
  note: string | null;
  received_at: string;
  source: string;
  reversed_at: string | null;
  reverse_reason: string | null;
};

export type PaymentLinkRow = {
  id: string;
  reference: string;
  amount: number | string;
  customer_email: string;
  authorization_url: string;
  status: "pending" | "paid" | "cancelled";
  created_at: string;
};

const RECEIPT_COLUMNS = `id, receipt_number, status, order_source, enquiry_id, sales_order_id,
  order_reference, customer_name, school_name, phone, location, recorded_by_name,
  recorded_by_role, default_discount_percent, discount_percent, discount_reason,
  subtotal, discount_amount, total, notes, created_at, issued_at, voided_at, void_reason,
  payment_due_date`;

export function amountPaid(payments: PaymentRow[]) {
  return payments
    .filter((p) => !p.reversed_at)
    .reduce((sum, p) => sum + Number(p.amount), 0);
}

export async function getReceiptsForOrder(
  source: "website" | "team",
  orderId: string
) {
  const { supabase } = await requireAdmin();
  const column = source === "website" ? "enquiry_id" : "sales_order_id";

  const { data, error } = await supabase
    .from("receipts")
    .select(RECEIPT_COLUMNS)
    .eq(column, orderId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const receipts = (data ?? []) as unknown as ReceiptRow[];
  if (receipts.length === 0) return [];

  const { data: pays, error: payError } = await supabase
    .from("payments")
    .select("receipt_id, amount, reversed_at")
    .in("receipt_id", receipts.map((r) => r.id));
  if (payError) throw new Error(payError.message);

  return receipts.map((r) => {
    const paid = (pays ?? [])
      .filter((p) => p.receipt_id === r.id && !p.reversed_at)
      .reduce((s, p) => s + Number(p.amount), 0);
    return { ...r, paid };
  });
}

export async function getReceipt(id: string) {
  const { supabase } = await requireAdmin();

  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;

  const { data, error } = await supabase
    .from("receipts")
    .select(RECEIPT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const [lines, payments, links] = await Promise.all([
    supabase
      .from("receipt_lines")
      .select(
        "id, position, book_id, title, quantity_ordered, quantity_remaining, quantity_supplied, standard_price, unit_price, line_total"
      )
      .eq("receipt_id", id)
      .order("position", { ascending: true }),
    supabase
      .from("payments")
      .select("id, amount, method, reference, note, received_at, source, reversed_at, reverse_reason")
      .eq("receipt_id", id)
      .order("received_at", { ascending: true }),
    supabase
      .from("payment_links")
      .select("id, reference, amount, customer_email, authorization_url, status, created_at")
      .eq("receipt_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (lines.error) throw new Error(lines.error.message);
  if (payments.error) throw new Error(payments.error.message);
  if (links.error) throw new Error(links.error.message);

  const receipt = data as unknown as ReceiptRow;
  const paymentRows = (payments.data ?? []) as unknown as PaymentRow[];
  const paid = amountPaid(paymentRows);

  return {
    receipt,
    lines: (lines.data ?? []) as unknown as ReceiptLine[],
    payments: paymentRows,
    links: (links.data ?? []) as unknown as PaymentLinkRow[],
    paid,
    balance: Number(receipt.total) - paid,
  };
}
