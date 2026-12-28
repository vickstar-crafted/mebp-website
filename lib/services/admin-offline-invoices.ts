import "server-only";

import { requireAdmin } from "@/lib/admin-auth";

export type CounterLine = {
  position: number;
  title: string;
  quantity: number;
  unit_price: number | string;
  line_total: number | string;
};

export type CounterInvoiceRow = {
  number: string;
  clerk_id: string;
  clerk_name: string;
  status: "allocated" | "used" | "voided" | "missing";
  customer_name: string | null;
  allocated_at: string;
  printed_at_claimed: string | null;
  print_count: number;
  void_reason: string | null;
  synced_at: string | null;
  subtotal: number | string | null;
  discount_percent: number | string;
  discount_amount: number | string;
  discount_reason: string | null;
  total: number | string | null;
  flags: string[];
  review_status: "pending" | "accepted" | "rejected";
  reviewed_at: string | null;
  review_note: string | null;
  needs_attention: boolean;
  lines: CounterLine[];
};

export type ClerkSendRow = {
  clerk_id: string;
  clerk_name: string;
  synced_at: string;
  device_label: string | null;
  invoices_count: number;
  voided_count: number;
  prints_count: number;
  flagged_count: number;
  missing_count: number;
  rejected_count: number;
};

export type DayTotal = {
  day: string;
  clerk_name: string;
  invoices: number;
  cancelled: number;
  total: number;
  discounts: number;
};

/** What each warning on a counter invoice means, in plain words. */
export const FLAG_TEXT: Record<string, string> = {
  skipped_number: "A number was skipped: he used a later number first.",
  reported_late: "This number was reported only after it had been marked missing.",
  time_before_number_was_given: "The time on it is earlier than when the number was given to him.",
  time_in_future: "The time on it is in the future.",
  late_sync: "It was sent more than 36 hours after it was made.",
  printed_many_times: "It was printed 3 or more times.",
  price_not_from_pack: "A price on it is not a price the office gave him.",
  discount_over_limit: "The discount is above the limit he is allowed.",
  discount_without_reason: "A discount was given with no reason written.",
};

const LAGOS_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

type RawInvoice = Omit<CounterInvoiceRow, "clerk_name" | "needs_attention" | "lines"> & {
  offline_invoice_lines: CounterLine[] | null;
};

function needsAttention(row: { status: string; flags: string[]; review_status: string }) {
  return row.review_status === "pending" && (row.status === "missing" || row.flags.length > 0);
}

/** How many counter invoices are waiting for the admin's decision (menu badge). */
export async function countCounterAttention(): Promise<number> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("offline_invoices")
    .select("status, flags, review_status")
    .eq("review_status", "pending")
    .neq("status", "allocated")
    .limit(1000);
  if (error) throw new Error("Unable to count counter invoices.");
  return (data ?? []).filter((r) => needsAttention(r as never)).length;
}

/** Counter invoices sent from the offline desk, with sends and daily totals. */
export async function getCounterOverview() {
  const { supabase } = await requireAdmin();

  const [invoiceRes, syncRes] = await Promise.all([
    supabase
      .from("offline_invoices")
      .select(
        "number, clerk_id, status, customer_name, allocated_at, printed_at_claimed, print_count, void_reason, synced_at, subtotal, discount_percent, discount_amount, discount_reason, total, flags, review_status, reviewed_at, review_note, offline_invoice_lines(position, title, quantity, unit_price, line_total)"
      )
      .neq("status", "allocated")
      .order("seq", { ascending: false })
      .limit(400),
    supabase
      .from("offline_syncs")
      .select(
        "clerk_id, clerk_name, synced_at, device_label, invoices_count, voided_count, prints_count, flagged_count, missing_count, rejected_count"
      )
      .order("synced_at", { ascending: false })
      .limit(60),
  ]);
  if (invoiceRes.error || syncRes.error) throw new Error("Unable to load counter invoices.");

  const raw = (invoiceRes.data ?? []) as unknown as RawInvoice[];
  const syncs = (syncRes.data ?? []) as ClerkSendRow[];

  const clerkIds = [...new Set(raw.map((r) => r.clerk_id))];
  const names = new Map<string, string>();
  for (const s of syncs) if (s.clerk_name) names.set(s.clerk_id, s.clerk_name);
  const unknown = clerkIds.filter((id) => !names.has(id));
  if (unknown.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", unknown);
    for (const p of profiles ?? []) names.set(p.id, p.full_name || p.email || "Clerk");
  }

  const invoices: CounterInvoiceRow[] = raw.map((r) => {
    const flags = Array.isArray(r.flags) ? r.flags : [];
    return {
      ...r,
      flags,
      clerk_name: names.get(r.clerk_id) ?? "Clerk",
      needs_attention: needsAttention({ status: r.status, flags, review_status: r.review_status }),
      lines: [...(r.offline_invoice_lines ?? [])].sort((a, b) => a.position - b.position),
    };
  });

  // The most recent send from each clerk.
  const lastSend = new Map<string, ClerkSendRow>();
  for (const s of syncs) if (!lastSend.has(s.clerk_id)) lastSend.set(s.clerk_id, s);

  // Money to expect per day and clerk (by the time on the invoice).
  const days = new Map<string, DayTotal>();
  for (const inv of invoices) {
    if (inv.status !== "used" && inv.status !== "voided") continue;
    const when = inv.printed_at_claimed ?? inv.synced_at;
    if (!when) continue;
    const day = LAGOS_DAY.format(new Date(when));
    const key = `${day}|${inv.clerk_id}`;
    const row =
      days.get(key) ??
      ({ day, clerk_name: inv.clerk_name, invoices: 0, cancelled: 0, total: 0, discounts: 0 } as DayTotal);
    if (inv.status === "voided") {
      row.cancelled += 1;
    } else {
      row.invoices += 1;
      row.total += Math.round(Number(inv.total ?? 0) * 100) / 100;
      row.discounts += Math.round(Number(inv.discount_amount ?? 0) * 100) / 100;
    }
    days.set(key, row);
  }
  const dayTotals = [...days.values()]
    .map((d) => ({ ...d, total: Math.round(d.total * 100) / 100, discounts: Math.round(d.discounts * 100) / 100 }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.clerk_name.localeCompare(b.clerk_name)))
    .slice(0, 14);

  return {
    invoices,
    lastSends: [...lastSend.values()],
    dayTotals,
    attention: invoices.filter((i) => i.needs_attention).length,
  };
}
