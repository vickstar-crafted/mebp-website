import { requireStaff } from "@/lib/portal-auth";

// =========================================================
// STAFF
// =========================================================

export async function getStaffDashboardData() {
  const { supabase, user } = await requireStaff();

  const { data: assignments, error: assignmentsError } = await supabase
    .from("staff_schools")
    .select("school_id, assigned_at")
    .eq("profile_id", user.id)
    .eq("is_active", true)
    .order("assigned_at", { ascending: false });

  if (assignmentsError) {
    throw new Error("Unable to load your assigned schools.");
  }

  const schoolIds = (assignments ?? []).map((a) => a.school_id);

  let schools: {
    id: string;
    name: string;
    school_code: string | null;
    city: string | null;
    state: string | null;
    contact_person: string | null;
    phone: string | null;
  }[] = [];

  if (schoolIds.length > 0) {
    const { data, error } = await supabase
      .from("schools")
      .select("id, name, school_code, city, state, contact_person, phone")
      .in("id", schoolIds)
      .order("name", { ascending: true });

    if (error) {
      throw new Error("Unable to load your assigned schools.");
    }

    schools = data ?? [];
  }

  // RLS limits this to the signed-in staff member's own requests.
  const { data: requests, error: requestsError } = await supabase
    .from("school_registration_requests")
    .select("id, name, status, created_at, rejection_reason")
    .order("created_at", { ascending: false });

  if (requestsError) {
    throw new Error("Unable to load your registration requests.");
  }

  const allRequests = requests ?? [];

  return {
    schools,
    requestCounts: {
      pending: allRequests.filter((r) => r.status === "pending").length,
      approved: allRequests.filter((r) => r.status === "approved").length,
      rejected: allRequests.filter((r) => r.status === "rejected").length,
    },
    recentRequests: allRequests.slice(0, 5),
  };
}
