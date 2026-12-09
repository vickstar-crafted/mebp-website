
import { requireAdmin } from "@/lib/admin-auth";

export async function getSchoolAssignmentData() {
  const { supabase } = await requireAdmin();

  // Retrieve current active Staff assignments.
  const {
    data: assignments,
    error: assignmentsError,
  } = await supabase
    .from("staff_schools")
    .select(`
      id,
      profile_id,
      school_id,
      assigned_by,
      assigned_at
    `)
    .eq("is_active", true)
    .order("assigned_at", { ascending: false });

  if (assignmentsError) {
    throw new Error("Unable to load current school assignments.");
  }

  // Retrieve eligible Staff accounts.
  const {
    data: eligibleStaff,
    error: staffError,
  } = await supabase
    .from("profiles")
    .select(`
      id,
      full_name,
      email,
      phone
    `)
    .eq("role", "staff")
    .eq("is_active", true)
    .eq("invitation_status", "accepted")
    .order("full_name", { ascending: true });

  if (staffError) {
    throw new Error("Unable to load eligible Staff members.");
  }

  // Retrieve profiles referenced by current assignments.
  const assignedProfileIds = [
    ...new Set(
      (assignments ?? []).map(
        (assignment) => assignment.profile_id
      )
    ),
  ];

  let assignedProfiles: {
    id: string;
    full_name: string | null;
    email: string | null;
    phone: string | null;
  }[] = [];

  if (assignedProfileIds.length > 0) {
    const {
      data,
      error,
    } = await supabase
      .from("profiles")
      .select("id, full_name, email, phone")
      .in("id", assignedProfileIds);

    if (error) {
      throw new Error("Unable to load assigned Staff details.");
    }

    assignedProfiles = data ?? [];
  }

  return {
    assignments: assignments ?? [],
    eligibleStaff: eligibleStaff ?? [],
    assignedProfiles,
  };
}

// =========================================================
// READ-ONLY STAFF ASSIGNMENT HISTORY
// =========================================================

export async function getSchoolAssignmentHistory() {
  const { supabase } = await requireAdmin();

  // Retrieve immutable assignment history.
  const {
    data: history,
    error: historyError,
  } = await supabase
    .from("staff_school_assignment_history")
    .select(`
      id,
      school_id,
      previous_assignment_id,
      new_assignment_id,
      previous_staff_id,
      new_staff_id,
      action,
      changed_by,
      reason,
      created_at
    `)
    .order("created_at", { ascending: false });

  if (historyError) {
  console.error("School assignment history retrieval failed:", {
    message: historyError.message,
    details: historyError.details,
    hint: historyError.hint,
    code: historyError.code,
  });

  throw new Error(
    `Unable to load school assignment history: ${historyError.message}`
  );
}

  // Collect all Staff and Admin profile IDs referenced in history.
  const profileIds = [
    ...new Set(
      (history ?? [])
        .flatMap((record) => [
          record.previous_staff_id,
          record.new_staff_id,
          record.changed_by,
        ])
        .filter((id): id is string => Boolean(id))
    ),
  ];

  let historyProfiles: {
    id: string;
    full_name: string | null;
    email: string | null;
  }[] = [];

  // Retrieve profile details separately.
  if (profileIds.length > 0) {
    const {
      data,
      error,
    } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", profileIds);

    if (error) {
      console.error(
        "Assignment history profile retrieval failed:",
        error
      );

      throw new Error(
        "Unable to load assignment history user details."
      );
    }

    historyProfiles = data ?? [];
  }

  return {
    history: history ?? [],
    historyProfiles,
  };
}
