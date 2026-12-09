
import { requireAdmin } from "@/lib/admin-auth";

export async function getSchools() {
  const { supabase } = await requireAdmin();

  const { data, error } = await supabase
    .from("schools")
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
      is_active,
      created_at,
      updated_at
    `)
    .order("created_at", {
      ascending: false,
    });

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
}

export async function getSchoolById(id: string) {
  const { supabase } = await requireAdmin();

  if (!id || typeof id !== "string") {
    throw new Error("Invalid school ID.");
  }

  const { data, error } = await supabase
    .from("schools")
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
      is_active,
      created_at,
      updated_at
    `)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}
