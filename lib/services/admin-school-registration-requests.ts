
import { requireAdmin } from "@/lib/admin-auth";

export async function getSchoolRegistrationRequests() {
  const { supabase } = await requireAdmin();

  const { data: requests, error: requestsError } = await supabase
    .from("school_registration_requests")
    .select(`
      id,
      submitted_by,
      name,
      school_code,
      contact_person,
      address,
      city,
      state,
      phone,
      email,
      status,
      reviewed_by,
      reviewed_at,
      rejection_reason,
      approved_school_id,
      created_at,
      updated_at
    `)
    .order("created_at", {
      ascending: false,
    });

  if (requestsError) {
    console.error(
      "Failed to retrieve school registration requests:",
      requestsError.message
    );

    throw new Error(
      "Unable to load school registration requests."
    );
  }

  if (!requests || requests.length === 0) {
    return [];
  }

  // Collect all submitters and reviewers without duplicates.
  const profileIds = Array.from(
    new Set(
      requests.flatMap((request) =>
        [request.submitted_by, request.reviewed_by].filter(
          (id): id is string => Boolean(id)
        )
      )
    )
  );

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", profileIds);

  if (profilesError) {
    console.error(
      "Failed to retrieve request-related profiles:",
      profilesError.message
    );

    throw new Error(
      "Unable to load the staff and administrator details for registration requests."
    );
  }

  const profileMap = new Map(
    (profiles ?? []).map((profile) => [
      profile.id,
      profile,
    ])
  );

  return requests.map((request) => ({
    ...request,
    submitted_by_profile:
      profileMap.get(request.submitted_by) ?? null,
    reviewed_by_profile: request.reviewed_by
      ? profileMap.get(request.reviewed_by) ?? null
      : null,
  }));
}
