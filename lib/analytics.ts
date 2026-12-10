/**
 * Pure helpers for grouping orders by day, month and year.
 * No database or framework code lives here, so it is easy to test.
 *
 * All dates are read in Nigerian time (Africa/Lagos, UTC+1, no daylight
 * saving) so an order placed at 11:30pm counts towards the day it was made.
 */

export const TIME_ZONE = "Africa/Lagos";

export type TimeView = "day" | "month" | "year";
export type SourceFilter = "all" | "website" | "team";
export type OrderSource = "website" | "team";

export type OrderRecord = {
  id: string;
  dateKey: string; // YYYY-MM-DD in Nigerian time
  status: string;
  copies: number;
  books: number;
  source: OrderSource;
  school: string | null;
};

export type Bucket = {
  key: string;
  label: string;
  longLabel: string;
  orders: number;
  copies: number;
  pending: number;
  processing: number;
  completed: number;
  cancelled: number;
};

export type Totals = {
  orders: number;
  copies: number;
  averageCopies: number;
  pending: number;
  processing: number;
  completed: number;
  cancelled: number;
};

export type DateRange = {
  start: string;
  end: string;
  prevStart: string | null;
  prevEnd: string | null;
  keys: string[];
};

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const dateParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hourParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

export function toDateKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = dateParts.formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function currentHour(): number {
  return Number(hourParts.format(new Date()));
}

function parseKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
  const date = parseKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return formatKey(date);
}

/** Adds months to a YYYY-MM key. */
export function addMonths(monthKey: string, months: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return formatKey(date).slice(0, 7);
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round(
    (parseKey(toKey).getTime() - parseKey(fromKey).getTime()) / 86_400_000
  );
}

export function weekdayIndex(key: string): number {
  // 0 = Monday ... 6 = Sunday
  return (parseKey(key).getUTCDay() + 6) % 7;
}

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function format(key: string, options: Intl.DateTimeFormatOptions) {
  return parseKey(key).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    ...options,
  });
}

export function formatLongDate(key: string) {
  return format(key, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ---------------------------------------------------------------------------
// Ranges and buckets
// ---------------------------------------------------------------------------

export const VIEW_LENGTH = { day: 30, month: 12 } as const;

export function bucketKeyOf(view: TimeView, dateKey: string): string {
  if (view === "day") return dateKey;
  if (view === "month") return dateKey.slice(0, 7);
  return dateKey.slice(0, 4);
}

/**
 * Works out the dates a view covers, and the equally long period before it
 * (used to say whether things are going up or down).
 */
export function getRange(
  view: TimeView,
  today: string,
  earliest: string | null
): DateRange {
  if (view === "day") {
    const count = VIEW_LENGTH.day;
    const start = addDays(today, -(count - 1));

    return {
      start,
      end: today,
      prevStart: addDays(start, -count),
      prevEnd: addDays(start, -1),
      keys: Array.from({ length: count }, (_, i) => addDays(start, i)),
    };
  }

  if (view === "month") {
    const count = VIEW_LENGTH.month;
    const thisMonth = today.slice(0, 7);
    const firstMonth = addMonths(thisMonth, -(count - 1));

    return {
      start: `${firstMonth}-01`,
      end: today,
      prevStart: `${addMonths(firstMonth, -count)}-01`,
      prevEnd: addDays(`${firstMonth}-01`, -1),
      keys: Array.from({ length: count }, (_, i) => addMonths(firstMonth, i)),
    };
  }

  const thisYear = Number(today.slice(0, 4));
  const firstYear = Math.min(
    earliest ? Number(earliest.slice(0, 4)) : thisYear,
    thisYear - 1
  );

  return {
    start: `${firstYear}-01-01`,
    end: today,
    prevStart: null,
    prevEnd: null,
    keys: Array.from({ length: thisYear - firstYear + 1 }, (_, i) =>
      String(firstYear + i)
    ),
  };
}

export function bucketLabels(view: TimeView, key: string) {
  if (view === "day") {
    return {
      label: format(key, { day: "numeric", month: "short" }),
      longLabel: format(key, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    };
  }

  if (view === "month") {
    const first = `${key}-01`;
    return {
      label: format(first, { month: "short", year: "2-digit" }),
      longLabel: format(first, { month: "long", year: "numeric" }),
    };
  }

  return { label: key, longLabel: key };
}

export function inRange(dateKey: string, start: string, end: string) {
  return dateKey >= start && dateKey <= end;
}

export function buildBuckets(
  view: TimeView,
  keys: string[],
  records: OrderRecord[]
): Bucket[] {
  const buckets = new Map<string, Bucket>(
    keys.map((key) => [
      key,
      {
        key,
        ...bucketLabels(view, key),
        orders: 0,
        copies: 0,
        pending: 0,
        processing: 0,
        completed: 0,
        cancelled: 0,
      },
    ])
  );

  for (const record of records) {
    const bucket = buckets.get(bucketKeyOf(view, record.dateKey));
    if (!bucket) continue;

    bucket.orders += 1;
    bucket.copies += record.copies;
    addStatus(bucket, record.status);
  }

  return keys.map((key) => buckets.get(key)!);
}

function addStatus(
  target: {
    pending: number;
    processing: number;
    completed: number;
    cancelled: number;
  },
  status: string
) {
  if (status === "Pending") target.pending += 1;
  else if (status === "Processing") target.processing += 1;
  else if (status === "Completed") target.completed += 1;
  else if (status === "Cancelled") target.cancelled += 1;
}

export function summarise(records: OrderRecord[]): Totals {
  const totals: Totals = {
    orders: records.length,
    copies: 0,
    averageCopies: 0,
    pending: 0,
    processing: 0,
    completed: 0,
    cancelled: 0,
  };

  for (const record of records) {
    totals.copies += record.copies;
    addStatus(totals, record.status);
  }

  totals.averageCopies =
    totals.orders > 0 ? Math.round(totals.copies / totals.orders) : 0;

  return totals;
}

// ---------------------------------------------------------------------------
// Comparisons
// ---------------------------------------------------------------------------

export type Change =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "flat" }
  | { kind: "up"; percent: number }
  | { kind: "down"; percent: number };

/** Describes how a number moved compared with an earlier one. */
export function compare(current: number, previous: number | null): Change {
  if (previous === null) return { kind: "none" };
  if (previous === 0) return current > 0 ? { kind: "new" } : { kind: "none" };
  if (current === previous) return { kind: "flat" };

  const percent = Math.round((Math.abs(current - previous) / previous) * 100);
  return current > previous
    ? { kind: "up", percent }
    : { kind: "down", percent };
}

export function monthToDate(today: string) {
  const month = today.slice(0, 7);
  const prevMonth = addMonths(month, -1);
  const [year, monthNumber] = prevMonth.split("-").map(Number);
  const daysInPrevMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const day = Math.min(Number(today.slice(8, 10)), daysInPrevMonth);

  return {
    start: `${month}-01`,
    end: today,
    prevStart: `${prevMonth}-01`,
    prevEnd: `${prevMonth}-${String(day).padStart(2, "0")}`,
  };
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

export function plural(count: number, singular: string, pluralForm?: string) {
  return `${count.toLocaleString()} ${
    count === 1 ? singular : (pluralForm ?? `${singular}s`)
  }`;
}

export const VIEW_TEXT = {
  day: {
    unit: "day",
    heading: "Day by day",
    period: "the last 30 days",
    previous: "the 30 days before",
  },
  month: {
    unit: "month",
    heading: "Month by month",
    period: "the last 12 months",
    previous: "the 12 months before",
  },
  year: {
    unit: "year",
    heading: "Year by year",
    period: "all years on record",
    previous: "",
  },
} as const;

export type Insight = { tone: "good" | "warn" | "info"; text: string };

export function buildInsights(input: {
  view: TimeView;
  buckets: Bucket[];
  totals: Totals;
  previous: Totals | null;
  oldestPendingDays: number | null;
  pendingCount: number;
}): Insight[] {
  const { view, buckets, totals, previous } = input;
  const words = VIEW_TEXT[view];
  const insights: Insight[] = [];

  if (totals.orders === 0) {
    insights.push({
      tone: "info",
      text: `No orders were recorded in ${words.period}.`,
    });
  } else {
    const peak = buckets.reduce((best, bucket) =>
      bucket.orders > best.orders ? bucket : best
    );

    insights.push({
      tone: "info",
      text: `Busiest ${words.unit}: ${peak.longLabel}, with ${plural(peak.orders, "order")} and ${plural(peak.copies, "copy", "copies")}.`,
    });

    if (view === "day") {
      const quiet = buckets.filter((bucket) => bucket.orders === 0).length;
      if (quiet > 0) {
        insights.push({
          tone: "info",
          text: `No orders came in on ${quiet} of the last ${buckets.length} days.`,
        });
      }
    }
  }

  if (previous && previous.orders > 0) {
    const change = compare(totals.orders, previous.orders);

    if (change.kind === "up") {
      insights.push({
        tone: "good",
        text: `Orders are up ${change.percent}% on ${words.previous} (${totals.orders} compared with ${previous.orders}).`,
      });
    } else if (change.kind === "down") {
      insights.push({
        tone: "warn",
        text: `Orders are down ${change.percent}% on ${words.previous} (${totals.orders} compared with ${previous.orders}).`,
      });
    } else {
      insights.push({
        tone: "info",
        text: `Orders are level with ${words.previous} (${totals.orders} each).`,
      });
    }
  } else if (previous && totals.orders > 0) {
    insights.push({
      tone: "good",
      text: `There were no orders in ${words.previous}, so everything in ${words.period} is new activity.`,
    });
  }

  if (input.pendingCount > 0) {
    const age =
      input.oldestPendingDays !== null && input.oldestPendingDays > 0
        ? ` The oldest has been waiting ${plural(input.oldestPendingDays, "day")}.`
        : "";

    insights.push({
      tone: input.oldestPendingDays !== null && input.oldestPendingDays >= 7 ? "warn" : "info",
      text: `${plural(input.pendingCount, "order")} still ${input.pendingCount === 1 ? "needs" : "need"} action (Pending).${age}`,
    });
  } else {
    insights.push({ tone: "good", text: "Every order has been picked up. Nothing is waiting." });
  }

  return insights;
}

/** Rounds a chart ceiling up to a tidy number so gridlines read cleanly. */
export function niceMax(value: number, lines = 4): number {
  if (value <= lines) return lines;

  const rough = value / lines;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalised = rough / magnitude;
  const step =
    (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10) *
    magnitude;

  return step * lines;
}
