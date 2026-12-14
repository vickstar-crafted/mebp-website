
import { requireAdmin } from "@/lib/admin-auth";
import InviteUserForm from "./InviteUserForm";

export default async function AdminUsersPage() {
  const { supabase } = await requireAdmin();

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, role, is_active, invitation_status, created_at"
    )
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error("Unable to load user profiles.");
  }

  const users = profiles ?? [];

  const totalUsers = users.length;

  const totalStaff = users.filter(
    (user) => user.role === "staff"
  ).length;

  const totalAgents = users.filter(
    (user) => user.role === "agent"
  ).length;

  const totalClerks = users.filter(
    (user) => user.role === "clerk"
  ).length;

  const activeUsers = users.filter(
    (user) => user.is_active
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          Staff & Agents
        </h1>

        <p className="mt-2 text-gray-600">
          Manage administrator, staff, agent and invoice clerk accounts.
        </p>
      </div>

      {/* User statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Total Users", value: totalUsers },
          { label: "Staff Members", value: totalStaff },
          { label: "Agents", value: totalAgents },
          { label: "Invoice Clerks", value: totalClerks },
          { label: "Active Accounts", value: activeUsers },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
          >
            <p className="text-sm font-medium text-gray-600">
              {stat.label}
            </p>

            <p className="mt-3 text-3xl font-bold text-green-700">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Invitation form */}
      <InviteUserForm />

      {/* Registered accounts */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-6 py-5">
          <h2 className="text-xl font-semibold">
            Registered Accounts
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Accounts authorised to use the MEBP platform.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-6 py-4 font-semibold">
                  Name
                </th>
                <th className="px-6 py-4 font-semibold">
                  Email
                </th>
                <th className="px-6 py-4 font-semibold">
                  Phone
                </th>
                <th className="px-6 py-4 font-semibold">
                  Role
                </th>
                <th className="px-6 py-4 font-semibold">
                  Status
                </th>
                <th className="px-6 py-4 font-semibold">
                  Created
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium">
                    {user.full_name || "Not provided"}
                  </td>

                  <td className="px-6 py-4">
                    {user.email}
                  </td>

                  <td className="px-6 py-4">
                    {user.phone || "—"}
                  </td>

                  <td className="px-6 py-4 capitalize">
                    {user.role === "clerk" ? "Invoice clerk" : user.role}
                  </td>

                  <td className="px-6 py-4">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                          user.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {user.is_active ? "Active" : "Inactive"}
                      </span>

                      {user.invitation_status === "pending" && (
                        <span className="text-xs font-medium text-amber-600">
                          Invitation pending
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-6 py-4 text-gray-600">
                    {new Date(user.created_at).toLocaleDateString(
                      "en-GB",
                      {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      }
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {users.length === 0 && (
            <div className="px-6 py-12 text-center text-gray-500">
              No registered accounts found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
