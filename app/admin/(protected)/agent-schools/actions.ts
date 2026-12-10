"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type AgentSchoolState = { success: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function assignAgentToSchool(
  _prev: AgentSchoolState,
  formData: FormData
): Promise<AgentSchoolState> {
  try {
    const { supabase, user } = await requireAdmin();
    const agentId = text(formData, "agentId");
    const schoolId = text(formData, "schoolId");
    if (!UUID.test(agentId) || !UUID.test(schoolId)) {
      throw new Error("Choose an agent and a school.");
    }

    const { error } = await supabase.from("agent_schools").insert({
      profile_id: agentId,
      school_id: schoolId,
      assigned_by: user.id,
    });

    if (error) {
      if (error.code === "23505") {
        throw new Error("This agent is already assigned to that school.");
      }
      throw new Error(error.message);
    }

    revalidatePath("/admin/agent-schools");
    return { success: true, message: "Agent assigned." };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Unable to assign." };
  }
}

export async function endAgentAssignment(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "assignmentId");
  if (!UUID.test(id)) return;

  // The database records the end time and keeps the history.
  const { error } = await supabase
    .from("agent_schools")
    .update({ is_active: false })
    .eq("id", id)
    .eq("is_active", true);

  if (error) console.error("Ending agent assignment failed:", error.message);
  revalidatePath("/admin/agent-schools");
}
