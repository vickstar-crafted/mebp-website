import PageHeader from "@/components/ui/PageHeader";
import { getAgentSchoolData } from "@/lib/services/agent-schools";
import AssignForm from "./AssignForm";
import { endAgentAssignment } from "./actions";

export default async function AgentSchoolsPage() {
  const { agents, schools, assignments } = await getAgentSchoolData();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        title="Agents' Schools"
        description="Optional. Link agents to the schools they look after. Agents do not see this on their page. The history is kept when you end a link."
      />

      <AssignForm agents={agents} schools={schools} />

      <section className="space-y-3">
        <h2 className="font-semibold">Current assignments</h2>
        {assignments.length === 0 && (
          <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
            No agents are assigned to schools yet.
          </p>
        )}
        {assignments.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
            <div className="min-w-0">
              <p className="font-medium">{a.school?.name ?? "School no longer active"}</p>
              <p className="text-sm text-gray-600">
                {a.agent?.full_name || a.agent?.email || "Agent"} · since{" "}
                {new Date(a.assigned_at).toLocaleDateString("en-NG", {
                  timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
                })}
              </p>
            </div>
            <form action={endAgentAssignment}>
              <input type="hidden" name="assignmentId" value={a.id} />
              <button type="submit"
                className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50">
                End link
              </button>
            </form>
          </div>
        ))}
      </section>
    </div>
  );
}
