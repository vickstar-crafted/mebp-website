import { requireAgent } from "@/lib/portal-auth";
import { getMyOrderOverview } from "@/lib/services/sales-orders";
import StatCard from "@/components/ui/StatCard";
import ActionTile from "@/components/ui/ActionTile";
import RecentOrders from "@/components/orders/RecentOrders";

export default async function AgentDashboard() {
  const { profile } = await requireAgent();
  const overview = await getMyOrderOverview("agent");

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Welcome, {profile.full_name || "Agent"}
        </h1>
        <p className="mt-2 text-base text-gray-600">
          What would you like to do?
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ActionTile
          href="/agent/orders/new"
          title="Place a new order"
          hint="Choose the books and send them to the office"
          primary
        />
        <ActionTile
          href="/agent/orders"
          title="Look at my orders"
          hint="See what you have sent and how it is going"
        />
        <ActionTile
          href="/agent/help"
          title="Need help?"
          hint="Step-by-step guides"
        />
      </div>

      <div>
        <h2 className="mb-3 text-xl font-bold">My orders at a glance</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Orders sent" value={overview.total} />
          <StatCard
            label="Waiting for the office"
            value={overview.pending}
          />
          <StatCard
            label="Copies ordered"
            value={overview.copies.toLocaleString()}
          />
        </div>
      </div>

      <RecentOrders orders={overview.recent} basePath="/agent" />
    </section>
  );
}
