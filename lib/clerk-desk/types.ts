import type { ClerkInvoice } from "@/lib/services/clerk-invoices";

/** A book the clerk may put on a counter invoice. The price is the office's. */
export type DeskBook = { id: number; title: string; price: number };

/** What `clerk_offline_pack()` hands the desk each morning. */
export type DeskPack = {
  server_time: string;
  numbers: string[];
  books: DeskBook[];
  invoices: ClerkInvoice[];
  blocked_reason: string | null;
  max_discount_percent: number;
};

/** The pack as kept on this computer. */
export type StoredPack = DeskPack & {
  downloaded_at: string;
  clerk_id: string;
  clerk_name: string;
  /** Server time minus this computer's time when the pack was downloaded. */
  clock_offset_ms: number;
};

export type CounterLine = {
  book_id: number;
  title: string;
  quantity: number;
  unit_price: number;
};

/**
 * A counter invoice made on this computer. Once saved it is never edited:
 * only the print count, a cancellation and the "sent" state may change.
 */
export type CounterInvoice = {
  number: string;
  clerk_id: string;
  customer_name: string;
  lines: CounterLine[];
  discount_percent: number;
  discount_reason: string;
  subtotal: number;
  discount_amount: number;
  total: number;
  /** When it was made (this computer's clock, corrected to office time). */
  created_at: string;
  print_count: number;
  voided: boolean;
  void_reason: string;
  /** unsent: waiting for the end-of-day send. refused: the office rejected it. */
  state: "unsent" | "sent" | "refused";
  refused_reason: string;
  sent_at: string;
};

/** Prints of office invoices not yet reported to the office. */
export type OfficePrint = {
  receipt_id: string;
  count: number;
  last_printed_at: string;
};

export type PendingBatch = {
  batch_id: string;
  clerk_id: string;
  numbers: string[];
  prints: OfficePrint[];
  payload: unknown;
};

export type DraftInvoice = {
  customer_name: string;
  lines: CounterLine[];
  discount_percent: number;
  discount_reason: string;
};
