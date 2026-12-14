
import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";

export type PortalRole = "admin" | "staff" | "agent" | "clerk";

const PORTAL_PATHS: Record<PortalRole, string> = {
  admin: "/admin",
  staff: "/staff",
  agent: "/agent",
  clerk: "/clerk",
};

const LOGIN_PATH = "/admin/login";

export async function requireRole(expectedRole: PortalRole) {
  const supabase = await createClient();

  // Verify the current authenticated user.
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect(`${LOGIN_PATH}?error=login_required`);
  }

  // Retrieve the authoritative role from the database.
  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, invitation_status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error("Unable to verify account permissions.");
  }

  // Accounts without an active MEBP profile cannot access any portal.
  if (
    !profile ||
    profile.is_active !== true ||
    profile.invitation_status !== "accepted"
  ) {
    await supabase.auth.signOut();
    redirect(`${LOGIN_PATH}?error=account_inactive`);
  }

  
  // Reject invalid or unexpected database roles.
  const role = profile.role;

  if (
    role !== "admin" &&
    role !== "staff" &&
    role !== "agent" &&
    role !== "clerk"
  ) {
    await supabase.auth.signOut();
    redirect(`${LOGIN_PATH}?error=invalid_role`);
  }

  // The role has now been validated.
  const verifiedRole = role as PortalRole;

  // Send authenticated users to their own portal.
  // This does not grant access to the requested portal.
  if (verifiedRole !== expectedRole) {
    redirect(PORTAL_PATHS[verifiedRole]);
  }


  return {
    supabase,
    user,
    profile,
  };
}

export async function requireAdmin() {
  return requireRole("admin");
}

export async function requireStaff() {
  return requireRole("staff");
}

export async function requireAgent() {
  return requireRole("agent");
}

export async function requireClerk() {
  return requireRole("clerk");
}
