import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Delta from "@/components/analytics/Delta";
import StatusBreakdown from "@/components/analytics/StatusBreakdown";
import TrendChart from "@/components/analytics/TrendChart";
import { getDashboardData } from "@/lib/services/admin-insights";
import { getAdminNavCounts } from "@/lib/services/admin-nav";
import { currentHour, formatLongDate, plural } from "@/lib/analytics";

function greeting() {
  const hour = currentHour();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminDashboard() {
  const [data, counts] = await Promise.all([
    getDashboardData(),
    getAdminNavCounts(),
  ]);
  const teamWaitingToSupply = Math.max(
    data.pending.team - counts.needApproval,
    0
  );

  const attention = [
    {
      count: data.pending.website,
      text: `${plural(data.pending.website, "website order")} waiting to be picked up`,
      href: "/admin/orders",
      action: "Review",
    },
    {
      count: counts.needApproval,
      text: `${plural(counts.needApproval, "staff or agent order")} waiting for your approval`,
      href: "/admin/sales-orders",
      action: "Review",
    },
    {
      count: teamWaitingToSupply,
      text: `${plural(teamWaitingToSupply, "approved staff or agent order")} waiting to be supplied`,
      href: "/admin/sales-orders",
      action: "Review",
    },
    {
      count: counts.pendingCollections,
      text: `${plural(counts.pendingCollections, "payment")} collected by staff to confirm`,
      href: "/admin/collections",
      action: "Confirm",
    },
    {
      count: data.pendingRequests,
      text: `${plural(data.pendingRequests, "school registration request")} to approve or reject`,
      href: "/admin/schools",
      action: "Review",
    },
  ].filter((item) => item.count > 0);

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        title={`${greeting()}${data.adminName ? `, ${data.adminName}` : ""}`}
        description={formatLongDate(data.today)}
      />

      {/* Needs attention */}
      <Card className={attention.length > 0 ? "border-amber-200 bg-amber-50/60" : "border-green-200 bg-green-50/60"}>
        <h2 className="font-semibold text-gray-900">
          {attention.length > 0 ? "Needs your attention" : "All caught up"}
        </h2>

        {attention.length === 0 ? (
          <p className="mt-2 text-sm text-gray-700">
            No orders are waiting and there are no school requests to review.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-amber-200/70">
            {attention.map((item) => (
              <li
                key={item.href + item.text}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
              >
                <p className="min-w-0 text-sm text-gray-800">{item.text}</p>
                <Link
                  href={item.href}
                  className="shrink-0 rounded-lg bg-white px-3.5 py-2 text-sm font-medium text-green-700 shadow-sm ring-1 ring-gray-200 hover:bg-green-50"
                >
                  {item.action} →
                </Link>
              </li>
            ))}
          </ul>
        )}

        {data.pending.oldestDays !== null && data.pending.oldestDays >= 1 && (
          <p className="mt-3 text-xs text-gray-600">
            The oldest pending order has waited {plural(data.pending.oldestDays, "day")}.
          </p>
        )}
      </Card>

      {/* Quick actions */}
      <section aria-labelledby="quick-actions-heading">
        <h2
          id="quick-actions-heading"
          className="mb-3 text-xl font-bold text-gray-900"
        >
          What would you like to do?
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Look at customer orders",
              hint: "See new orders and update them",
              href: "/admin/orders",
            },
            {
              title: "Add or change a book",
              hint: "Prices, stock and covers",
              href: "/admin/books",
            },
            {
              title: "Invite a staff member or agent",
              hint: "Send them an email invitation",
              href: "/admin/users",
            },
            {
              title: "See money owed and received",
              hint: "Reports you can download",
              href: "/admin/reports",
            },
          ].map((tile) => (
            <Link
              key={tile.href}
              href={tile.href}
              className="flex min-h-24 flex-col justify-center rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition hover:border-green-300 hover:bg-green-50"
            >
              <span className="text-lg font-semibold text-gray-900">
                {tile.title}
              </span>
              <span className="mt-1 text-sm text-gray-600">{tile.hint}</span>
            </Link>
          ))}
        </div>

        <p className="mt-3 text-sm text-gray-600">
          Not sure how to do something?{" "}
          <Link
            href="/admin/help"
            className="font-semibold text-green-700 underline"
          >
            Open the step-by-step help
          </Link>
          .
        </p>
      </section>

      {/* Key figures */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Orders today"
          value={data.ordersToday}
          hint="Website + staff & agents"
          footer={
            <Delta
              change={data.todayChange}
              suffix={`vs yesterday (${data.ordersYesterday})`}
            />
          }
        />
        <StatCard
          label="Orders this month"
          value={data.monthOrders}
          footer={
            <Delta
              change={data.monthOrdersChange}
              suffix={`vs same days last month (${data.lastMonthOrders})`}
            />
          }
        />
        <StatCard
          label="Copies this month"
          value={data.monthCopies.toLocaleString()}
          footer={
            <Delta change={data.monthCopiesChange} suffix="vs same days last month" />
          }
        />
        <StatCard
          label="Orders on record"
          value={data.statuses.orders.toLocaleString()}
          hint={`${data.statuses.copies.toLocaleString()} copies in total`}
        />
      </div>

      {/* Trend and status */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-gray-900">Orders, last 14 days</h2>
            <Link
              href="/admin/analytics"
              className="text-sm font-medium text-green-700 hover:underline"
            >
              Full analytics →
            </Link>
          </div>
          <div className="mt-5">
            <TrendChart buckets={data.trend} metric="orders" compact />
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold text-gray-900">Where orders stand</h2>
          <StatusBreakdown
            pending={data.statuses.pending}
            processing={data.statuses.processing}
            completed={data.statuses.completed}
            cancelled={data.statuses.cancelled}
          />
        </Card>
      </div>

      {/* Team and schools */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Active schools" value={data.activeSchools} />
        <StatCard label="Active staff" value={data.activeStaff} />
        <StatCard label="Active agents" value={data.activeAgents} />
      </div>

      {/* Recent orders */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-semibold text-gray-900">Latest website orders</h2>
            <Link href="/admin/orders" className="text-sm font-medium text-green-700 hover:underline">
              View all
            </Link>
          </div>

          {data.recentWebsite.length === 0 ? (
            <p className="py-6 text-sm text-gray-500">No website orders yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {data.recentWebsite.map((order) => (
                <li key={order.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="break-all font-medium text-green-700 hover:underline"
                    >
                      {order.order_reference}
                    </Link>
                    <StatusBadge status={order.status} />
                  </div>
                  <p className="mt-1 truncate text-sm text-gray-600">
                    {order.customer_name}
                    {order.school_name ? ` · ${order.school_name}` : ""}
                  </p>
                  <p className="text-xs text-gray-500">
                    {plural(order.total_copies ?? 0, "copy", "copies")} · {formatDate(order.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-semibold text-gray-900">Latest staff & agent orders</h2>
            <Link href="/admin/sales-orders" className="text-sm font-medium text-green-700 hover:underline">
              View all
            </Link>
          </div>

          {data.recentTeam.length === 0 ? (
            <p className="py-6 text-sm text-gray-500">
              No staff or agent orders yet. They appear here once your team starts recording orders.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {data.recentTeam.map((order) => (
                <li key={order.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/admin/sales-orders/${order.id}`}
                      className="break-all font-medium text-green-700 hover:underline"
                    >
                      {order.order_reference}
                    </Link>
                    <StatusBadge status={order.status} />
                  </div>
                  <p className="mt-1 truncate text-sm text-gray-600">
                    {order.school_name} · by {order.creator} ({order.created_by_role})
                  </p>
                  <p className="text-xs text-gray-500">
                    {plural(order.total_copies ?? 0, "copy", "copies")} · {formatDate(order.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
