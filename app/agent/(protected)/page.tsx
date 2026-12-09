
import { requireAgent } from "@/lib/portal-auth";

export default async function AgentDashboard() {
  const { profile } = await requireAgent();

  return (
    <section>
      <h2 className="text-2xl font-bold">
        Welcome, {profile.full_name || "Agent"}
      </h2>

      <p className="mt-2 text-gray-600">
        This is your MEBP agent workspace.
      </p>

      <div className="mt-8 rounded-xl border border-gray-200 bg-white p-6">
        <h3 className="text-lg font-semibold">
          Agent Dashboard
        </h3>

        <p className="mt-2 text-sm text-gray-600">
          Your assigned schools, orders, supplies and account
          information will appear here.
        </p>
      </div>
    </section>
  );
}
