import Link from "next/link";
import { requireAgent } from "@/lib/portal-auth";
import { getMyOrderOverview } from "@/lib/services/sales-orders";
import StatCard from "@/components/ui/StatCard";
import RecentOrders from "@/components/orders/RecentOrders";

export default async function AgentDashboard() {
  const { profile } = await requireAgent();
  const overview = await getMyOrderOverview("agent");

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">
            Welcome, {profile.full_name || "Agent"}
          </h2>
          <p className="mt-2 text-gray-600">
            This is your MEBP agent workspace.
          </p>
        </div>

        <Link
          href="/agent/orders/new"
          className="inline-flex min-h-11 items-center rounded-lg bg-green-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-800"
        >
          + New Order
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="My Orders" value={overview.total} />
        <StatCard label="Pending Orders" value={overview.pending} />
        <StatCard
          label="Copies Ordered"
          value={overview.copies.toLocaleString()}
        />
      </div>

      <RecentOrders orders={overview.recent} basePath="/agent" />
    </section>
  );
}
