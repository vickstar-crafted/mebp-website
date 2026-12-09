
"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type SchoolReviewActionState = {
  success: boolean;
  message: string;
  schoolId?: string;
};

function isValidUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

// =========================================================
// APPROVE SCHOOL REGISTRATION REQUEST
// =========================================================

export async function approveSchoolRegistrationRequest(
  _previousState: SchoolReviewActionState,
  formData: FormData
): Promise<SchoolReviewActionState> {
  const requestId = String(
    formData.get("requestId") ?? ""
  ).trim();

  if (!isValidUUID(requestId)) {
    return {
      success: false,
      message: "Invalid school registration request.",
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { data, error } = await supabase.rpc(
      "admin_approve_school_registration_request",
      {
        p_request_id: requestId,
      }
    );

    if (error) {
      console.error(
        "School registration approval failed:",
        error.message
      );

      if (
        error.message.includes("school code is already registered") ||
        error.message.includes("school code conflicts")
      ) {
        return {
          success: false,
          message:
            "This school code is already registered. Review the official school registry before proceeding.",
        };
      }

      if (error.message.includes("already been reviewed")) {
        return {
          success: false,
          message:
            "This request has already been reviewed. Refresh the page to see its latest status.",
        };
      }

      if (error.message.includes("not found")) {
        return {
          success: false,
          message:
            "The selected registration request could not be found.",
        };
      }

      if (
        error.message.includes("Only active, accepted administrators")
      ) {
        return {
          success: false,
          message:
            "Your account is not authorized to approve registration requests.",
        };
      }

      return {
        success: false,
        message:
          "Unable to approve this registration request. Please try again.",
      };
    }

    if (typeof data !== "string" || !isValidUUID(data)) {
      console.error(
        "School approval returned an unexpected result."
      );

      return {
        success: false,
        message:
          "The approval result could not be confirmed. Refresh the page before attempting another action.",
      };
    }

    revalidatePath("/admin/schools");
    revalidatePath("/staff/school-registration");

    return {
      success: true,
      message:
        "School registration request approved. The school has been added to the official registry.",
      schoolId: data,
    };
  } catch (error) {
    console.error(
      "School registration approval action failed:",
      error
    );

    return {
      success: false,
      message:
        "An unexpected error occurred while approving this request.",
    };
  }
}

// =========================================================
// REJECT SCHOOL REGISTRATION REQUEST
// =========================================================

export async function rejectSchoolRegistrationRequest(
  _previousState: SchoolReviewActionState,
  formData: FormData
): Promise<SchoolReviewActionState> {
  const requestId = String(
    formData.get("requestId") ?? ""
  ).trim();

  const rejectionReason = String(
    formData.get("rejectionReason") ?? ""
  ).trim();

  if (!isValidUUID(requestId)) {
    return {
      success: false,
      message: "Invalid school registration request.",
    };
  }

  if (
    rejectionReason.length < 1 ||
    rejectionReason.length > 1000
  ) {
    return {
      success: false,
      message:
        "Please provide a rejection reason containing between 1 and 1000 characters.",
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase.rpc(
      "admin_reject_school_registration_request",
      {
        p_request_id: requestId,
        p_rejection_reason: rejectionReason,
      }
    );

    if (error) {
      console.error(
        "School registration rejection failed:",
        error.message
      );

      if (error.message.includes("already been reviewed")) {
        return {
          success: false,
          message:
            "This request has already been reviewed. Refresh the page to see its latest status.",
        };
      }

      if (error.message.includes("not found")) {
        return {
          success: false,
          message:
            "The selected registration request could not be found.",
        };
      }

      if (
        error.message.includes("Only active, accepted administrators")
      ) {
        return {
          success: false,
          message:
            "Your account is not authorized to reject registration requests.",
        };
      }

      return {
        success: false,
        message:
          "Unable to reject this registration request. Please try again.",
      };
    }

    revalidatePath("/admin/schools");
    revalidatePath("/staff/school-registration");

    return {
      success: true,
      message:
        "School registration request has been rejected successfully.",
    };
  } catch (error) {
    console.error(
      "School registration rejection action failed:",
      error
    );

    return {
      success: false,
      message:
        "An unexpected error occurred while rejecting this request.",
    };
  }
}
