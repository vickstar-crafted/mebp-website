import { requireAdmin } from "@/lib/admin-auth";

export async function getAgentSchoolData() {
  const { supabase } = await requireAdmin();

  const [assignments, agents, schools] = await Promise.all([
    supabase
      .from("agent_schools")
      .select("id, profile_id, school_id, assigned_at")
      .eq("is_active", true)
      .order("assigned_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("role", "agent")
      .eq("is_active", true)
      .eq("invitation_status", "accepted")
      .order("full_name", { ascending: true }),
    supabase
      .from("schools")
      .select("id, name, city")
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  if (assignments.error) throw new Error(assignments.error.message);
  if (agents.error) throw new Error(agents.error.message);
  if (schools.error) throw new Error(schools.error.message);

  const agentMap = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const schoolMap = new Map((schools.data ?? []).map((s) => [s.id, s]));

  return {
    agents: agents.data ?? [],
    schools: schools.data ?? [],
    assignments: (assignments.data ?? []).map((a) => ({
      id: a.id as string,
      assigned_at: a.assigned_at as string,
      agent: agentMap.get(a.profile_id) ?? null,
      school: schoolMap.get(a.school_id) ?? null,
    })),
  };
}
