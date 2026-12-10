import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import {
  buildBuckets,
  buildInsights,
  compare,
  daysBetween,
  getRange,
  inRange,
  monthToDate,
  summarise,
  toDateKey,
  todayKey,
  weekdayIndex,
  addDays,
  type OrderRecord,
  type SourceFilter,
  type TimeView,
} from "@/lib/analytics";
import {
  countRows,
  fetchAll,
  type SupabaseLike,
} from "@/lib/services/query-helpers";

type WebOrderRow = {
  id: number;
  status: string;
  school_name: string | null;
  total_books: number | null;
  total_copies: number | null;
  created_at: string;
};

type TeamOrderRow = {
  id: string;
  status: string;
  school_name: string | null;
  total_books: number | null;
  total_copies: number | null;
  created_at: string;
};

async function loadOrderRecords(supabase: SupabaseLike) {
  const [web, team] = await Promise.all([
    fetchAll<WebOrderRow>((from, to) =>
      supabase
        .from("enquiries")
        .select("id, status, school_name, total_books, total_copies, created_at")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAll<TeamOrderRow>((from, to) =>
      supabase
        .from("sales_orders")
        .select("id, status, school_name, total_books, total_copies, created_at")
        .order("created_at", { ascending: true })
        .range(from, to)
    ),
  ]);

  const records: OrderRecord[] = [
    ...web.map((row) => ({
      id: `w-${row.id}`,
      dateKey: toDateKey(row.created_at),
      status: row.status,
      copies: row.total_copies ?? 0,
      books: row.total_books ?? 0,
      source: "website" as const,
      school: row.school_name?.trim() || null,
    })),
    ...team.map((row) => ({
      id: `t-${row.id}`,
      dateKey: toDateKey(row.created_at),
      status: row.status,
      copies: row.total_copies ?? 0,
      books: row.total_books ?? 0,
      source: "team" as const,
      school: row.school_name?.trim() || null,
    })),
  ];

  return records;
}

function pendingInfo(records: OrderRecord[], today: string) {
  const pending = records.filter((record) => record.status === "Pending");
  const oldest = pending.reduce<string | null>(
    (best, record) => (best === null || record.dateKey < best ? record.dateKey : best),
    null
  );

  return {
    count: pending.length,
    oldestDays: oldest ? Math.max(daysBetween(oldest, today), 0) : null,
  };
}

// =========================================================
// ANALYTICS PAGE
// =========================================================

export async function getAnalyticsData(view: TimeView, source: SourceFilter) {
  const { supabase } = await requireAdmin();

  const today = todayKey();
  const all = await loadOrderRecords(supabase);

  const earliest = all.reduce<string | null>(
    (best, record) => (best === null || record.dateKey < best ? record.dateKey : best),
    null
  );

  const range = getRange(view, today, earliest);
  const scoped = source === "all" ? all : all.filter((r) => r.source === source);

  const inPeriod = scoped.filter((r) => inRange(r.dateKey, range.start, range.end));
  const previousPeriod =
    range.prevStart && range.prevEnd
      ? scoped.filter((r) => inRange(r.dateKey, range.prevStart!, range.prevEnd!))
      : null;

  const buckets = buildBuckets(view, range.keys, inPeriod);
  const totals = summarise(inPeriod);
  const previous = previousPeriod ? summarise(previousPeriod) : null;
  const pending = pendingInfo(scoped, today);

  // Website vs staff and agents, always across everything in the period.
  const periodAllSources = all.filter((r) => inRange(r.dateKey, range.start, range.end));
  const sourceSplit = {
    website: summarise(periodAllSources.filter((r) => r.source === "website")),
    team: summarise(periodAllSources.filter((r) => r.source === "team")),
  };

  // Which days of the week are busiest.
  const weekdayOrders = [0, 0, 0, 0, 0, 0, 0];
  for (const record of inPeriod) {
    weekdayOrders[weekdayIndex(record.dateKey)] += 1;
  }

  // ---- Books and categories (only orders inside the period) --------------
  const periodIds = new Set(inPeriod.map((r) => r.id));

  const [webItems, teamItems, booksResult] = await Promise.all([
    source === "team"
      ? Promise.resolve([])
      : fetchAll<{ id: number; enquiry_id: number; book_id: number | null; quantity: number }>(
          (from, to) =>
            supabase
              .from("enquiry_items")
              .select("id, enquiry_id, book_id, quantity")
              .order("id", { ascending: true })
              .range(from, to)
        ),
    source === "website"
      ? Promise.resolve([])
      : fetchAll<{ id: number; order_id: string; book_id: number | null; quantity: number }>(
          (from, to) =>
            supabase
              .from("sales_order_items")
              .select("id, order_id, book_id, quantity")
              .order("id", { ascending: true })
              .range(from, to)
        ),
    supabase.from("books").select("id, title, category_name"),
  ]);

  if (booksResult.error) {
    throw new Error(booksResult.error.message);
  }

  const bookLookup = new Map((booksResult.data ?? []).map((b) => [b.id, b]));

  const items = [
    ...webItems
      .filter((item) => periodIds.has(`w-${item.enquiry_id}`))
      .map((item) => ({ book_id: item.book_id, quantity: item.quantity })),
    ...teamItems
      .filter((item) => periodIds.has(`t-${item.order_id}`))
      .map((item) => ({ book_id: item.book_id, quantity: item.quantity })),
  ];

  const bookTotals = new Map<number, { copies: number; orders: number }>();
  const categoryTotals = new Map<string, number>();

  for (const item of items) {
    if (item.book_id === null) continue;

    const current = bookTotals.get(item.book_id) ?? { copies: 0, orders: 0 };
    current.copies += item.quantity;
    current.orders += 1;
    bookTotals.set(item.book_id, current);

    const category = bookLookup.get(item.book_id)?.category_name ?? "Uncategorised";
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + item.quantity);
  }

  const topBooks = [...bookTotals.entries()]
    .map(([id, value]) => ({
      id,
      title: bookLookup.get(id)?.title ?? `Book #${id}`,
      category: bookLookup.get(id)?.category_name ?? null,
      ...value,
    }))
    .sort((a, b) => b.copies - a.copies)
    .slice(0, 10);

  const categoryCopies = [...categoryTotals.values()].reduce((a, b) => a + b, 0);
  const categories = [...categoryTotals.entries()]
    .map(([name, copies]) => ({
      name,
      copies,
      share: categoryCopies > 0 ? Math.round((copies / categoryCopies) * 100) : 0,
    }))
    .sort((a, b) => b.copies - a.copies);

  // ---- Schools (as typed on the order form) ---------------------------------
  const schoolTotals = new Map<string, { name: string; orders: number; copies: number }>();
  for (const record of inPeriod) {
    if (!record.school) continue;

    const key = record.school.toLowerCase();
    const current = schoolTotals.get(key) ?? { name: record.school, orders: 0, copies: 0 };
    current.orders += 1;
    current.copies += record.copies;
    schoolTotals.set(key, current);
  }

  const topSchools = [...schoolTotals.values()]
    .sort((a, b) => b.copies - a.copies)
    .slice(0, 10);

  return {
    range: { start: range.start, end: range.end },
    buckets,
    totals,
    previous,
    pending,
    sourceSplit,
    weekdayOrders,
    topBooks,
    topSchools,
    categories,
    insights: buildInsights({
      view,
      buckets,
      totals,
      previous,
      oldestPendingDays: pending.oldestDays,
      pendingCount: pending.count,
    }),
  };
}

// =========================================================
// DASHBOARD
// =========================================================

export async function getDashboardData() {
  const { supabase, profile } = await requireAdmin();

  const today = todayKey();
  const yesterday = addDays(today, -1);
  const month = monthToDate(today);

  const [
    records,
    activeSchools,
    pendingRequests,
    activeStaff,
    activeAgents,
    recentWebResult,
    recentTeamResult,
  ] = await Promise.all([
    loadOrderRecords(supabase),
    countRows(supabase, "schools", { is_active: true }),
    countRows(supabase, "school_registration_requests", { status: "pending" }),
    countRows(supabase, "profiles", {
      role: "staff",
      is_active: true,
      invitation_status: "accepted",
    }),
    countRows(supabase, "profiles", {
      role: "agent",
      is_active: true,
      invitation_status: "accepted",
    }),
    supabase
      .from("enquiries")
      .select(
        "id, order_reference, customer_name, school_name, total_copies, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("sales_orders")
      .select(
        "id, order_reference, school_name, total_copies, status, created_at, created_by, created_by_role"
      )
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (recentWebResult.error) {
    throw new Error(recentWebResult.error.message);
  }

  if (recentTeamResult.error) {
    console.error("Unable to load recent staff and agent orders.", recentTeamResult.error.message);
    throw new Error("Unable to load recent staff and agent orders.");
  }

  // Names of the staff and agents who recorded the latest team orders.
  const recentTeam = recentTeamResult.data ?? [];
  const creatorIds = [...new Set(recentTeam.map((order) => order.created_by))];
  const creatorNames = new Map<string, string>();

  if (creatorIds.length > 0) {
    const { data: creators } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", creatorIds);

    for (const creator of creators ?? []) {
      creatorNames.set(creator.id, creator.full_name || creator.email || "Team member");
    }
  }

  // ---- Numbers -------------------------------------------------------------
  const countOn = (day: string) =>
    records.filter((record) => record.dateKey === day).length;

  const thisMonth = summarise(
    records.filter((r) => inRange(r.dateKey, month.start, month.end))
  );
  const lastMonth = summarise(
    records.filter((r) => inRange(r.dateKey, month.prevStart, month.prevEnd))
  );

  const last14 = getRange("day", today, null).keys.slice(-14);
  const trend = buildBuckets(
    "day",
    last14,
    records.filter((r) => inRange(r.dateKey, last14[0], today))
  );

  const everything = summarise(records);
  const pending = pendingInfo(records, today);
  const pendingWebsite = records.filter(
    (r) => r.source === "website" && r.status === "Pending"
  ).length;
  const pendingTeam = pending.count - pendingWebsite;

  return {
    adminName: profile.full_name?.trim().split(/\s+/)[0] || null,
    today,
    ordersToday: countOn(today),
    ordersYesterday: countOn(yesterday),
    todayChange: compare(countOn(today), countOn(yesterday)),
    monthOrders: thisMonth.orders,
    monthOrdersChange: compare(thisMonth.orders, lastMonth.orders),
    monthCopies: thisMonth.copies,
    monthCopiesChange: compare(thisMonth.copies, lastMonth.copies),
    lastMonthOrders: lastMonth.orders,
    trend,
    statuses: everything,
    pending: {
      total: pending.count,
      website: pendingWebsite,
      team: pendingTeam,
      oldestDays: pending.oldestDays,
    },
    pendingRequests,
    activeSchools,
    activeStaff,
    activeAgents,
    recentWebsite: recentWebResult.data ?? [],
    recentTeam: recentTeam.map((order) => ({
      ...order,
      creator: creatorNames.get(order.created_by) ?? "Team member",
    })),
  };
}
