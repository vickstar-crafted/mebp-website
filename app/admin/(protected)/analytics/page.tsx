import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import Card from "@/components/ui/Card";
import BarList from "@/components/ui/BarList";
import Delta from "@/components/analytics/Delta";
import SegmentedLinks from "@/components/analytics/SegmentedLinks";
import StatusBreakdown from "@/components/analytics/StatusBreakdown";
import TrendChart from "@/components/analytics/TrendChart";
import { getAnalyticsData } from "@/lib/services/admin-insights";
import {
  VIEW_TEXT,
  WEEKDAYS,
  compare,
  plural,
  type SourceFilter,
  type TimeView,
} from "@/lib/analytics";

type SearchParams = Promise<{
  view?: string;
  source?: string;
  metric?: string;
}>;

const VIEWS: TimeView[] = ["day", "month", "year"];
const SOURCES: SourceFilter[] = ["all", "website", "team"];

const VIEW_LABEL: Record<TimeView, string> = {
  day: "Daily",
  month: "Monthly",
  year: "Yearly",
};

const SOURCE_LABEL: Record<SourceFilter, string> = {
  all: "All orders",
  website: "Website",
  team: "Staff & Agents",
};

const TONE_STYLE = {
  good: "border-green-200 bg-green-50 text-green-900",
  warn: "border-amber-200 bg-amber-50 text-amber-900",
  info: "border-gray-200 bg-gray-50 text-gray-800",
} as const;

const TONE_MARK = { good: "▲", warn: "!", info: "•" } as const;

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;

  const view = VIEWS.includes(params.view as TimeView)
    ? (params.view as TimeView)
    : "month";
  const source = SOURCES.includes(params.source as SourceFilter)
    ? (params.source as SourceFilter)
    : "all";
  const metric = params.metric === "copies" ? "copies" : "orders";

  const data = await getAnalyticsData(view, source);
  const words = VIEW_TEXT[view];

  const href = (next: Partial<{ view: string; source: string; metric: string }>) => {
    const query = new URLSearchParams({
      view,
      source,
      metric,
      ...next,
    });
    return `/admin/analytics?${query.toString()}`;
  };

  const previousSuffix = data.previous ? `vs ${words.previous}` : undefined;
  const rows = [...data.buckets].reverse();

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        title="Order Trends"
        description="How orders are coming in, and what customers are asking for. Dates use Nigerian time."
      />

      {/* Controls */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <SegmentedLinks
          label="Group by"
          options={VIEWS.map((v) => ({
            label: VIEW_LABEL[v],
            href: href({ view: v }),
            active: v === view,
          }))}
        />
        <SegmentedLinks
          label="Orders from"
          options={SOURCES.map((s) => ({
            label: SOURCE_LABEL[s],
            href: href({ source: s }),
            active: s === source,
          }))}
        />
      </div>

      <p className="text-sm text-gray-600">
        Showing {SOURCE_LABEL[source].toLowerCase()} for{" "}
        <span className="font-semibold text-gray-900">{words.period}</span>.
      </p>

      {/* What stands out */}
      <Card>
        <h2 className="font-semibold text-gray-900">What stands out</h2>
        <ul className="mt-4 space-y-2">
          {data.insights.map((insight) => (
            <li
              key={insight.text}
              className={`flex gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${TONE_STYLE[insight.tone]}`}
            >
              <span aria-hidden="true" className="w-3 shrink-0 text-center font-bold">
                {TONE_MARK[insight.tone]}
              </span>
              <span>{insight.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* Key figures */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Orders"
          value={data.totals.orders.toLocaleString()}
          footer={
            <Delta
              change={compare(data.totals.orders, data.previous?.orders ?? null)}
              suffix={previousSuffix}
            />
          }
        />
        <StatCard
          label="Copies requested"
          value={data.totals.copies.toLocaleString()}
          footer={
            <Delta
              change={compare(data.totals.copies, data.previous?.copies ?? null)}
              suffix={previousSuffix}
            />
          }
        />
        <StatCard
          label="Average copies per order"
          value={data.totals.averageCopies.toLocaleString()}
          footer={
            <Delta
              change={compare(
                data.totals.averageCopies,
                data.previous ? data.previous.averageCopies : null
              )}
              suffix={previousSuffix}
            />
          }
        />
        <StatCard
          label="Waiting for action"
          value={data.pending.count.toLocaleString()}
          hint={
            data.pending.count === 0
              ? "Everything is picked up"
              : data.pending.oldestDays && data.pending.oldestDays > 0
                ? `Oldest has waited ${plural(data.pending.oldestDays, "day")} (all time)`
                : "Pending orders, all time"
          }
        />
      </div>

      {/* Trend chart */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-gray-900">
              {metric === "orders" ? "Orders" : "Copies requested"} per{" "}
              {words.unit}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Darker column is the current {words.unit}.
            </p>
          </div>

          <SegmentedLinks
            label="Measure"
            options={[
              { label: "Orders", href: href({ metric: "orders" }), active: metric === "orders" },
              { label: "Copies", href: href({ metric: "copies" }), active: metric === "copies" },
            ]}
          />
        </div>

        <div className="mt-6">
          <TrendChart buckets={data.buckets} metric={metric} />
        </div>
      </Card>

      {/* Period table */}
      <Card className="px-0 pb-2 sm:px-0">
        <h2 className="px-6 font-semibold text-gray-900">{words.heading}</h2>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-y border-gray-200 bg-gray-50 text-gray-600">
              <tr>
                <th scope="col" className="px-6 py-3 font-semibold">
                  {words.unit[0].toUpperCase() + words.unit.slice(1)}
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Orders</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Copies</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Avg copies</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Pending</th>
                <th scope="col" className="px-6 py-3 text-right font-semibold">vs earlier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((bucket, index) => {
                const earlier = rows[index + 1];
                const change = earlier
                  ? compare(bucket.orders, earlier.orders)
                  : ({ kind: "none" } as const);
                const empty = bucket.orders === 0;

                return (
                  <tr key={bucket.key} className={empty ? "text-gray-400" : "text-gray-800"}>
                    <th scope="row" className="whitespace-nowrap px-6 py-2.5 font-medium">
                      {bucket.longLabel}
                    </th>
                    <td className="px-3 py-2.5 text-right">{bucket.orders}</td>
                    <td className="px-3 py-2.5 text-right">{bucket.copies.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right">
                      {empty ? "–" : Math.round(bucket.copies / bucket.orders).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-right">{bucket.pending || "–"}</td>
                    <td className="px-6 py-2.5 text-right">
                      <Delta change={change} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold text-gray-900">Where orders stand</h2>
          <StatusBreakdown
            pending={data.totals.pending}
            processing={data.totals.processing}
            completed={data.totals.completed}
            cancelled={data.totals.cancelled}
          />
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold text-gray-900">Who the orders came from</h2>
          <p className="mb-4 text-sm text-gray-500">
            Everything in {words.period}, whatever filter is chosen above.
          </p>
          <BarList
            unit=" orders"
            items={[
              {
                label: "Website customers",
                value: data.sourceSplit.website.orders,
                hint: `${plural(data.sourceSplit.website.copies, "copy", "copies")} requested`,
              },
              {
                label: "Staff & agents",
                value: data.sourceSplit.team.orders,
                hint: `${plural(data.sourceSplit.team.copies, "copy", "copies")} requested`,
              },
            ]}
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold text-gray-900">Most ordered books</h2>
          <BarList
            unit=" copies"
            emptyMessage="No book orders in this period."
            items={data.topBooks.map((book) => ({
              label: book.title,
              value: book.copies,
              hint: `${plural(book.orders, "order")}${book.category ? ` · ${book.category}` : ""}`,
            }))}
          />
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold text-gray-900">Top schools by copies</h2>
          <p className="mb-4 text-sm text-gray-500">
            Names are as customers typed them on the order form.
          </p>
          <BarList
            unit=" copies"
            emptyMessage="No school names in this period."
            items={data.topSchools.map((school) => ({
              label: school.name,
              value: school.copies,
              hint: plural(school.orders, "order"),
            }))}
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold text-gray-900">Copies by category</h2>
          <BarList
            unit=" copies"
            emptyMessage="No category data in this period."
            items={data.categories.map((category) => ({
              label: category.name,
              value: category.copies,
              hint: `${category.share}% of copies`,
            }))}
          />
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold text-gray-900">Busiest days of the week</h2>
          <p className="mb-4 text-sm text-gray-500">
            Orders placed on each weekday in {words.period}.
          </p>
          <BarList
            unit=" orders"
            items={WEEKDAYS.map((day, index) => ({
              label: day,
              value: data.weekdayOrders[index],
            }))}
          />
        </Card>
      </div>
    </div>
  );
}
