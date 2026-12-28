import type { ClerkInvoice } from "@/lib/services/clerk-invoices";
import type { CounterInvoice } from "./types";

/** A counter invoice in the shape the printed invoice layout expects. */
export function toClerkInvoice(invoice: CounterInvoice): ClerkInvoice {
  return {
    id: invoice.number,
    invoice_number: invoice.number,
    issued_at: invoice.created_at,
    order_reference: "Counter sale",
    school_name: null,
    customer_name: invoice.customer_name,
    phone: null,
    location: null,
    kind: "cash",
    due_date: null,
    lines: invoice.lines.map((l) => ({
      title: l.title,
      quantity: l.quantity,
      unit_price: l.unit_price,
      amount: (Math.round(l.unit_price * 100) * l.quantity) / 100,
    })),
    subtotal: invoice.subtotal,
    discount_percent: invoice.discount_percent,
    discount_amount: invoice.discount_amount,
    total: invoice.total,
    currency: "NGN",
    print_count: invoice.print_count,
  };
}

export function lagosDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
