import Link from "next/link";
import { requireStaff } from "@/lib/portal-auth";
import { getStaffDashboardData } from "@/lib/services/dashboard";
import { getMyOrderOverview } from "@/lib/services/sales-orders";
import StatCard from "@/components/ui/StatCard";
import ActionTile from "@/components/ui/ActionTile";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import SchoolList from "@/components/SchoolList";
import RecentOrders from "@/components/orders/RecentOrders";

const REQUEST_STYLES: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
};

export default async function StaffDashboard() {
  const { profile } = await requireStaff();
  const [data, overview] = await Promise.all([
    getStaffDashboardData(),
    getMyOrderOverview("staff"),
  ]);

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Welcome, {profile.full_name || "Staff Member"}
        </h1>
        <p className="mt-2 text-base text-gray-600">
          What would you like to do?
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ActionTile
          href="/staff/orders/new"
          title="Place a new order"
          hint="Choose the books and send them to the office"
          primary
        />
        <ActionTile
          href="/staff/orders"
          title="Look at my orders"
          hint="See what you have sent and how it is going"
        />
        <ActionTile
          href="/staff/school-registration"
          title="Add a new school"
          hint="Send a school to the office for approval"
        />
        <ActionTile
          href="/staff/help"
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

      <RecentOrders orders={overview.recent} basePath="/staff" />

      <div>
        <h2 className="mb-4 text-xl font-bold">My Schools</h2>
        <SchoolList
          schools={data.schools}
          emptyMessage="No schools are assigned to you yet. Schools you register are assigned to you once an Admin approves them."
        />
      </div>

      <Card>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold">Schools I have asked to add</h2>
          <Link
            href="/staff/school-registration"
            className="text-sm font-medium text-green-700 hover:underline"
          >
            Add a school or see all
          </Link>
        </div>

        {data.recentRequests.length === 0 ? (
          <p className="py-6 text-sm text-gray-500">
            You have not asked to add any schools yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-gray-100">
            {data.recentRequests.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">
                    {request.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    Submitted{" "}
                    {new Date(request.created_at).toLocaleDateString()}
                  </p>
                  {request.status === "rejected" &&
                    request.rejection_reason && (
                      <p className="mt-1 text-xs text-red-700">
                        Reason: {request.rejection_reason}
                      </p>
                    )}
                </div>

                <Badge
                  className={
                    REQUEST_STYLES[request.status] ??
                    "bg-gray-100 text-gray-800"
                  }
                >
                  {request.status.charAt(0).toUpperCase() +
                    request.status.slice(1)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
