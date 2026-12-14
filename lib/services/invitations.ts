
import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase-admin";

type InvitationInput = {
  fullName: string;
  email: string;
  phone?: string;
  role: "staff" | "agent" | "clerk";
};

export async function inviteMebpUser(input: InvitationInput) {
  // Verify the requester using the normal authenticated client.
  const { profile: adminProfile, user: adminUser } = await requireAdmin();

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone?.trim() || null;
  const role = input.role;

  if (!fullName || fullName.length < 2) {
    throw new Error("Enter a valid full name.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  if (role !== "staff" && role !== "agent" && role !== "clerk") {
    throw new Error("Only staff, agent and invoice clerk invitations are allowed.");
  }

  if (email === adminProfile.email.toLowerCase()) {
    throw new Error("You cannot invite the administrator as another kind of user.");
  }

  const adminClient = createAdminClient();

  // Check for an existing MEBP profile.
  const { data: existingProfile, error: lookupError } =
    await adminClient
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

  if (lookupError) {
    throw new Error("Unable to verify whether this email is already registered.");
  }

  if (existingProfile) {
    throw new Error("An MEBP profile already exists for this email address.");
  }

  // Send the invitation through Supabase Auth.
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  const { data: invitation, error: invitationError } =
    await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl}/auth/callback`,
      data: {
        full_name: fullName,
      },
    });

  if (invitationError || !invitation.user) {
    throw new Error(
      invitationError?.message || "Unable to send the invitation."
    );
  }

  const invitedUserId = invitation.user.id;

  // Create the pending MEBP profile.
  const { error: profileInsertError } = await adminClient
    .from("profiles")
    .insert({
      id: invitedUserId,
      email,
      full_name: fullName,
      phone,
      role,
      is_active: false,
      invitation_status: "pending",
    });

  if (profileInsertError) {
    // Remove the newly created Auth account if profile creation fails.
    const { error: cleanupError } =
      await adminClient.auth.admin.deleteUser(invitedUserId);

    if (cleanupError) {
      throw new Error(
        "Profile creation failed and the temporary Auth account could not be removed. Contact the administrator before retrying."
      );
    }

    throw new Error(
      "The invitation was created, but the MEBP profile could not be saved. Please try again."
    );
  }

  // Record who sent the invitation. This runs with the service role, which has
  // no signed-in user of its own, so the administrator is named explicitly.
  const { error: auditError } = await adminClient.rpc("write_audit_log", {
    p_action: "invite_sent",
    p_entity_type: "profiles",
    p_entity_id: invitedUserId,
    p_summary: `Invitation sent to ${fullName} (${email}) as ${role}`,
    p_details: { email, role },
    p_actor: adminUser.id,
  });

  if (auditError) {
    console.error("Unable to write invitation audit entry:", auditError.message);
  }

  return {
    success: true,
    email,
    role,
    message: `Invitation sent successfully to ${email}.`,
  };
}
