import Link from "next/link";
import { requireStaff } from "@/lib/portal-auth";
import { getStaffDashboardData } from "@/lib/services/dashboard";
import { getMyOrderOverview } from "@/lib/services/sales-orders";
import StatCard from "@/components/ui/StatCard";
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">
            Welcome, {profile.full_name || "Staff Member"}
          </h2>
          <p className="mt-2 text-gray-600">
            This is your MEBP staff workspace.
          </p>
        </div>

        <Link
          href="/staff/orders/new"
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

      <RecentOrders orders={overview.recent} basePath="/staff" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned Schools" value={data.schools.length} />
        <StatCard
          label="Requests Pending"
          value={data.requestCounts.pending}
        />
        <StatCard
          label="Requests Approved"
          value={data.requestCounts.approved}
        />
        <StatCard
          label="Requests Rejected"
          value={data.requestCounts.rejected}
        />
      </div>

      <div>
        <h3 className="mb-4 text-lg font-semibold">My Schools</h3>
        <SchoolList
          schools={data.schools}
          emptyMessage="No schools are assigned to you yet. Schools you register are assigned to you once an Admin approves them."
        />
      </div>

      <Card>
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-lg font-semibold">Recent Registration Requests</h3>
          <Link
            href="/staff/school-registration"
            className="text-sm font-medium text-green-700 hover:underline"
          >
            Submit or view all
          </Link>
        </div>

        {data.recentRequests.length === 0 ? (
          <p className="py-6 text-sm text-gray-500">
            You have not submitted any school registration requests.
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
