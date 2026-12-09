
"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type SchoolActionState = {
  success: boolean;
  message: string;
};

type SchoolFormData = {
  name: string;
  schoolCode: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  contactPerson: string;
};

type SchoolStatusResult = {
  success: boolean;
  changed?: boolean;
  previous_status?: boolean;
  new_status?: boolean;
  message?: string;
};

function getSchoolFormData(formData: FormData): SchoolFormData {
  return {
    name: String(formData.get("name") ?? "").trim(),
    schoolCode: String(formData.get("schoolCode") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    state: String(formData.get("state") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    contactPerson: String(formData.get("contactPerson") ?? "").trim(),
  };
}

function validateSchool(data: SchoolFormData): string | null {
  if (data.name.length < 2 || data.name.length > 200) {
    return "School name must contain between 2 and 200 characters.";
  }

  if (data.schoolCode.length > 50) {
    return "School code cannot exceed 50 characters.";
  }

  if (data.address.length > 500) {
    return "Address cannot exceed 500 characters.";
  }

  if (data.city.length > 100 || data.state.length > 100) {
    return "City and state cannot exceed 100 characters.";
  }

  if (data.phone.length > 30) {
    return "Phone number cannot exceed 30 characters.";
  }

  if (data.email.length > 254) {
    return "Email address is too long.";
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return "Enter a valid email address.";
  }

  if (data.contactPerson.length > 150) {
    return "Contact person cannot exceed 150 characters.";
  }

  return null;
}

function getSchoolUpdatePayload(data: SchoolFormData) {
  return {
    name: data.name,
    school_code: data.schoolCode || null,
    address: data.address || null,
    city: data.city || null,
    state: data.state || null,
    phone: data.phone || null,
    email: data.email || null,
    contact_person: data.contactPerson || null,
  };
}

function isValidSchoolId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id
  );
}

// =========================================================
// CREATE SCHOOL
// =========================================================

export async function createSchool(
  _previousState: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const schoolData = getSchoolFormData(formData);
  const validationError = validateSchool(schoolData);

  if (validationError) {
    return {
      success: false,
      message: validationError,
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase
      .from("schools")
      .insert(getSchoolUpdatePayload(schoolData));

    if (error) {
      if (error.code === "23505") {
        return {
          success: false,
          message:
            "This school code is already registered. Please use a different code.",
        };
      }

      console.error("School registration failed:", error.message);

      return {
        success: false,
        message: "Unable to register this school. Please try again.",
      };
    }

    revalidatePath("/admin/schools");

    return {
      success: true,
      message: "School registered successfully.",
    };
  } catch (error) {
    console.error("School registration action failed:", error);

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while registering the school.",
    };
  }
}

// =========================================================
// UPDATE SCHOOL
// =========================================================

export async function updateSchool(
  _previousState: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const schoolId = String(formData.get("schoolId") ?? "").trim();

  if (!isValidSchoolId(schoolId)) {
    return {
      success: false,
      message: "Invalid school selection.",
    };
  }

  const schoolData = getSchoolFormData(formData);
  const validationError = validateSchool(schoolData);

  if (validationError) {
    return {
      success: false,
      message: validationError,
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { data, error } = await supabase
      .from("schools")
      .update({
        ...getSchoolUpdatePayload(schoolData),
        updated_at: new Date().toISOString(),
      })
      .eq("id", schoolId)
      .select("id")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        return {
          success: false,
          message:
            "This school code is already registered. Please use a different code.",
        };
      }

      console.error("School update failed:", error.message);

      return {
        success: false,
        message: "Unable to update this school. Please try again.",
      };
    }

    if (!data) {
      return {
        success: false,
        message:
          "School not found or you do not have permission to update it.",
      };
    }

    revalidatePath("/admin/schools");

    return {
      success: true,
      message: "School information updated successfully.",
    };
  } catch (error) {
    console.error("School update action failed:", error);

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating the school.",
    };
  }
}

// =========================================================
// CHANGE SCHOOL STATUS
// =========================================================

export async function changeSchoolStatus(
  _previousState: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const schoolId = String(formData.get("schoolId") ?? "").trim();
  const targetStatus = String(formData.get("isActive") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!isValidSchoolId(schoolId)) {
    return {
      success: false,
      message: "Invalid school selection.",
    };
  }

  if (targetStatus !== "true" && targetStatus !== "false") {
    return {
      success: false,
      message: "Invalid school status selected.",
    };
  }

  if (reason.length < 5 || reason.length > 1000) {
    return {
      success: false,
      message:
        "Please provide a reason containing between 5 and 1000 characters.",
    };
  }

  const isActive = targetStatus === "true";

  try {
    const { supabase } = await requireAdmin();

    const { data, error } = await supabase.rpc(
      "admin_change_school_status",
      {
        p_school_id: schoolId,
        p_is_active: isActive,
        p_reason: reason,
      }
    );

    if (error) {
      console.error("School status change failed:", error.message);

      if (error.message.includes("active Staff assignments")) {
        return {
          success: false,
          message:
            "This school cannot be deactivated because it has active Staff assignments. End or reassign those assignments first.",
        };
      }

      if (error.message.includes("School not found")) {
        return {
          success: false,
          message: "The selected school could not be found.",
        };
      }

      if (error.message.includes("Only an active Admin")) {
        return {
          success: false,
          message:
            "You are not authorized to change this school's status.",
        };
      }

      return {
        success: false,
        message:
          "Unable to change the school status. Please try again.",
      };
    }

    const result = data as SchoolStatusResult | null;

    if (!result || result.success !== true) {
      return {
        success: false,
        message:
          result?.message ??
          "The school status could not be changed.",
      };
    }

    revalidatePath("/admin/schools");

    return {
      success: true,
      message:
        result.message ??
        (isActive
          ? "School successfully reactivated."
          : "School successfully deactivated."),
    };
  } catch (error) {
    console.error("School status action failed:", error);

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while changing the school status.",
    };
  }
}

// =========================================================
// ASSIGN SCHOOL TO STAFF
// =========================================================

export async function assignSchoolToStaff(
  _previousState: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const schoolId = String(formData.get("schoolId") ?? "").trim();
  const staffId = String(formData.get("staffId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!isValidSchoolId(schoolId)) {
    return {
      success: false,
      message: "Invalid school selection.",
    };
  }

  if (!isValidSchoolId(staffId)) {
    return {
      success: false,
      message: "Invalid Staff member selection.",
    };
  }

  if (reason.length < 5 || reason.length > 1000) {
    return {
      success: false,
      message:
        "Please provide a reason containing between 5 and 1000 characters.",
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase.rpc("assign_school_to_staff", {
      p_school_id: schoolId,
      p_new_staff_id: staffId,
      p_reason: reason,
    });

    if (error) {
      console.error("School Staff assignment failed:", error.message);

      if (error.message.includes("already assigned")) {
        return {
          success: false,
          message:
            "This Staff member is already assigned to this school.",
        };
      }

      if (
        error.message.includes("already has an active assignment")
      ) {
        return {
          success: false,
          message:
            "This school already has an active Staff assignment. Refresh the page and try again.",
        };
      }

      if (error.message.includes("School not found")) {
        return {
          success: false,
          message: "The selected school could not be found.",
        };
      }

      if (error.message.includes("school is not active")) {
        return {
          success: false,
          message:
            "Only active schools can receive Staff assignments.",
        };
      }

      if (error.message.includes("Staff")) {
        return {
          success: false,
          message:
            "The selected Staff account is no longer eligible for assignment. Refresh the page and try again.",
        };
      }

      if (error.message.includes("Only an active Admin")) {
        return {
          success: false,
          message:
            "You are not authorized to assign Staff to schools.",
        };
      }

      return {
        success: false,
        message:
          "Unable to assign this Staff member. Please try again.",
      };
    }

    revalidatePath("/admin/schools");

    return {
      success: true,
      message: "Staff member successfully assigned to the school.",
    };
  } catch (error) {
    console.error("School Staff assignment action failed:", error);

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while assigning Staff.",
    };
  }
}

// =========================================================
// END SCHOOL STAFF ASSIGNMENT
// =========================================================

export async function endSchoolStaffAssignment(
  _previousState: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const schoolId = String(formData.get("schoolId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!isValidSchoolId(schoolId)) {
    return {
      success: false,
      message: "Invalid school selection.",
    };
  }

  if (reason.length < 5 || reason.length > 1000) {
    return {
      success: false,
      message:
        "Please provide a reason containing between 5 and 1000 characters.",
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase.rpc(
      "end_school_staff_assignment",
      {
        p_school_id: schoolId,
        p_reason: reason,
      }
    );

    if (error) {
      console.error(
        "Ending school Staff assignment failed:",
        error.message
      );

      if (
        error.message.includes("no active Staff assignment")
      ) {
        return {
          success: false,
          message:
            "This school no longer has an active Staff assignment. Refresh the page and try again.",
        };
      }

      if (error.message.includes("School does not exist")) {
        return {
          success: false,
          message: "The selected school could not be found.",
        };
      }

      if (error.message.includes("Only an active Admin")) {
        return {
          success: false,
          message:
            "You are not authorized to end Staff assignments.",
        };
      }

      return {
        success: false,
        message:
          "Unable to end this Staff assignment. Please try again.",
      };
    }

    revalidatePath("/admin/schools");

    return {
      success: true,
      message:
        "Staff assignment successfully ended. The school is now unassigned.",
    };
  } catch (error) {
    console.error(
      "End Staff assignment action failed:",
      error
    );

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while ending the assignment.",
    };
  }
}
