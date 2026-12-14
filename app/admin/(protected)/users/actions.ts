
"use server";

import { revalidatePath } from "next/cache";
import { inviteMebpUser } from "@/lib/services/invitations";

export type InvitationActionState = {
  success: boolean;
  message: string;
};

export async function createInvitation(
  _previousState: InvitationActionState,
  formData: FormData
): Promise<InvitationActionState> {
  const fullName = String(formData.get("fullName") || "");
  const email = String(formData.get("email") || "");
  const phone = String(formData.get("phone") || "");
  const role = String(formData.get("role") || "");

  if (role !== "staff" && role !== "agent" && role !== "clerk") {
    return {
      success: false,
      message: "Select a valid account role.",
    };
  }

  try {
    const result = await inviteMebpUser({
      fullName,
      email,
      phone,
      role,
    });

    revalidatePath("/admin/users");

    return {
      success: true,
      message: result.message,
    };
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Something went wrong while sending the invitation.",
    };
  }
}
