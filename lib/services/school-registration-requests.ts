
import { requireStaff } from "@/lib/portal-auth";

export async function getMySchoolRegistrationRequests() {
  const { supabase } = await requireStaff();

  const { data, error } = await supabase
    .from("school_registration_requests")
    .select(`
      id,
      name,
      school_code,
      address,
      city,
      state,
      phone,
      email,
      contact_person,
      status,
      reviewed_at,
      rejection_reason,
      approved_school_id,
      created_at,
      updated_at
    `)
    .order("created_at", {
      ascending: false,
    });

  if (error) {
    console.error(
      "Failed to retrieve school registration requests:",
      error.message
    );

    throw new Error(
      "Unable to load your school registration requests."
    );
  }

  return data ?? [];
}
