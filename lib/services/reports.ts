import { requireAdmin } from "@/lib/admin-auth";
import { fetchAll } from "@/lib/services/query-helpers";
import {
  addDays,
  bucketKeyOf,
  bucketLabels,
  todayKey,
  toDateKey,
  type TimeView,
} from "@/lib/analytics";

export type ReportFilters = {
  view: TimeView;
  from: string;
  to: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseReportFilters(raw: Record<string, string | undefined>): ReportFilters {
  const today = todayKey();
  const view: TimeView = raw.view === "day" || raw.view === "year" ? raw.view : "month";
  const from = raw.from && DATE.test(raw.from) ? raw.from : `${today.slice(0, 7)}-01`;
  const to = raw.to && DATE.test(raw.to) ? raw.to : today;
  return from <= to ? { view, from, to } : { view, from: to, to: from };
}

type ReceiptRow = {
  id: string;
  receipt_number: string;
  order_source: "website" | "team";
  order_reference: string;
  school_name: string | null;
  customer_name: string | null;
  recorded_by: string | null;
  recorded_by_name: string | null;
  recorded_by_role: string;
  discount_percent: number | string;
  subtotal: number | string;
  discount_amount: number | string;
  total: number | string;
  issued_at: string;
};

type PaymentRow = {
  receipt_id: string;
  amount: number | string;
  method: string;
  received_at: string;
  reversed_at: string | null;
};

export type ReportData = {
  filters: ReportFilters;
  totals: {
    receipts: number;
    subtotal: number;
    discount: number;
    revenue: number;
    collected: number;
    outstanding: number;
  };
  periods: { key: string; label: string; receipts: number; revenue: number; discount: number; collected: number }[];
  byPerson: { name: string; role: string; receipts: number; revenue: number; discount: number }[];
  bySchool: { name: string; receipts: number; revenue: number }[];
  byMethod: { method: string; count: number; amount: number }[];
  receiptRows: (ReceiptRow & { paid: number })[];
  lowStock: { title: string; quantity: number; threshold: number }[];
  uncounted: number;
};

const round = (n: number) => Math.round(n * 100) / 100;

export async function getReportData(filters: ReportFilters): Promise<ReportData> {
  const { supabase } = await requireAdmin();

  // Dates are Nigerian calendar days; widen the query by a day and trim by Lagos date.
  const since = `${addDays(filters.from, -1)}T00:00:00Z`;
  const until = `${addDays(filters.to, 2)}T00:00:00Z`;

  const [receipts, payments, stock, books] = await Promise.all([
    fetchAll<ReceiptRow>((from, to) =>
      supabase
        .from("receipts")
        .select(
          "id, receipt_number, order_source, order_reference, school_name, customer_name, recorded_by, recorded_by_name, recorded_by_role, discount_percent, subtotal, discount_amount, total, issued_at"
        )
        .eq("status", "issued")
        .gte("issued_at", since)
        .lt("issued_at", until)
        .order("issued_at", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: ReceiptRow[] | null; error: { message: string } | null }>
    ),
    fetchAll<PaymentRow>((from, to) =>
      supabase
        .from("payments")
        .select("receipt_id, amount, method, received_at, reversed_at")
        .is("reversed_at", null)
        .order("received_at", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: PaymentRow[] | null; error: { message: string } | null }>
    ),
    supabase.from("book_stock").select("book_id, quantity, low_stock_threshold"),
    supabase.from("books").select("id, title"),
  ]);

  if (stock.error) throw new Error(stock.error.message);
  if (books.error) throw new Error(books.error.message);

  const inRange = (iso: string) => {
    const k = toDateKey(iso);
    return k >= filters.from && k <= filters.to;
  };

  const rows = receipts.filter((r) => inRange(r.issued_at));

  const paidByReceipt = new Map<string, number>();
  for (const p of payments) {
    paidByReceipt.set(p.receipt_id, (paidByReceipt.get(p.receipt_id) ?? 0) + Number(p.amount));
  }

  const totals = { receipts: rows.length, subtotal: 0, discount: 0, revenue: 0, collected: 0, outstanding: 0 };
  const periodMap = new Map<string, { receipts: number; revenue: number; discount: number; collected: number }>();
  const personMap = new Map<string, { name: string; role: string; receipts: number; revenue: number; discount: number }>();
  const schoolMap = new Map<string, { name: string; receipts: number; revenue: number }>();

  const bucket = (key: string) => {
    const existing = periodMap.get(key) ?? { receipts: 0, revenue: 0, discount: 0, collected: 0 };
    periodMap.set(key, existing);
    return existing;
  };

  for (const r of rows) {
    const total = Number(r.total);
    const discount = Number(r.discount_amount);
    totals.subtotal += Number(r.subtotal);
    totals.discount += discount;
    totals.revenue += total;
    totals.collected += paidByReceipt.get(r.id) ?? 0;

    const b = bucket(bucketKeyOf(filters.view, toDateKey(r.issued_at)));
    b.receipts += 1;
    b.revenue += total;
    b.discount += discount;

    const personKey = r.recorded_by ?? "website";
    const person = personMap.get(personKey) ?? {
      name: r.recorded_by_name ?? "Website customers",
      role: r.recorded_by_role,
      receipts: 0, revenue: 0, discount: 0,
    };
    person.receipts += 1;
    person.revenue += total;
    person.discount += discount;
    personMap.set(personKey, person);

    const schoolName = (r.school_name || r.customer_name || "Unknown").trim();
    const school = schoolMap.get(schoolName.toLowerCase()) ?? { name: schoolName, receipts: 0, revenue: 0 };
    school.receipts += 1;
    school.revenue += total;
    schoolMap.set(schoolName.toLowerCase(), school);
  }
  totals.outstanding = totals.revenue - totals.collected;

  // Money collected in the period, by the day it was received.
  const methodMap = new Map<string, { count: number; amount: number }>();
  for (const p of payments) {
    if (!inRange(p.received_at)) continue;
    const m = methodMap.get(p.method) ?? { count: 0, amount: 0 };
    m.count += 1;
    m.amount += Number(p.amount);
    methodMap.set(p.method, m);
  }
  // Collected per period uses the receipt's issue period so each row reconciles with revenue.
  for (const r of rows) {
    const b = bucket(bucketKeyOf(filters.view, toDateKey(r.issued_at)));
    b.collected += paidByReceipt.get(r.id) ?? 0;
  }

  const titleById = new Map((books.data ?? []).map((b) => [b.id as number, b.title as string]));
  const counted = (stock.data ?? []).filter((s) => s.quantity !== null);
  const lowStock = counted
    .filter((s) => (s.quantity as number) <= (s.low_stock_threshold as number))
    .map((s) => ({
      title: titleById.get(s.book_id as number) ?? `Book ${s.book_id}`,
      quantity: s.quantity as number,
      threshold: s.low_stock_threshold as number,
    }))
    .sort((a, b) => a.quantity - b.quantity);

  return {
    filters,
    totals: {
      receipts: totals.receipts,
      subtotal: round(totals.subtotal),
      discount: round(totals.discount),
      revenue: round(totals.revenue),
      collected: round(totals.collected),
      outstanding: round(totals.outstanding),
    },
    periods: Array.from(periodMap.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, v]) => ({ key, label: bucketLabels(filters.view, key).longLabel, ...v })),
    byPerson: Array.from(personMap.values()).sort((a, b) => b.revenue - a.revenue),
    bySchool: Array.from(schoolMap.values()).sort((a, b) => b.revenue - a.revenue),
    byMethod: Array.from(methodMap.entries()).map(([method, v]) => ({ method, ...v })),
    receiptRows: rows.map((r) => ({ ...r, paid: paidByReceipt.get(r.id) ?? 0 })),
    lowStock,
    uncounted: (books.data ?? []).length - counted.length,
  };
}
