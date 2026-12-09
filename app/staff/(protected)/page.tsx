
import { requireStaff } from "@/lib/portal-auth";

export default async function StaffDashboard() {
  const { profile } = await requireStaff();

  return (
    <section>
      <h2 className="text-2xl font-bold">
        Welcome, {profile.full_name || "Staff Member"}
      </h2>

      <p className="mt-2 text-gray-600">
        This is your MEBP staff workspace.
      </p>

      <div className="mt-8 rounded-xl border border-gray-200 bg-white p-6">
        <h3 className="text-lg font-semibold">
          Staff Dashboard
        </h3>

        <p className="mt-2 text-sm text-gray-600">
          Your assigned schools, orders, supplies and account
          information will appear here.
        </p>
      </div>
    </section>
  );
}
