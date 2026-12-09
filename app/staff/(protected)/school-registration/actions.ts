
"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/portal-auth";

export type SchoolRequestActionState = {
  success: boolean;
  message: string;
  requestId?: string;
};

type SchoolRequestFormData = {
  name: string;
  schoolCode: string;
  contactPerson: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
};

function getFormData(formData: FormData): SchoolRequestFormData {
  return {
    name: String(formData.get("name") ?? "").trim(),
    schoolCode: String(formData.get("schoolCode") ?? "").trim(),
    contactPerson: String(formData.get("contactPerson") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    state: String(formData.get("state") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
  };
}

function validateSchoolRequest(
  data: SchoolRequestFormData
): string | null {
  if (data.name.length < 2 || data.name.length > 200) {
    return "School name must contain between 2 and 200 characters.";
  }

  if (data.schoolCode.length > 50) {
    return "School code cannot exceed 50 characters.";
  }

  if (data.contactPerson.length > 150) {
    return "Contact person cannot exceed 150 characters.";
  }

  if (data.address.length > 500) {
    return "School address cannot exceed 500 characters.";
  }

  if (data.city.length > 100 || data.state.length > 100) {
    return "City and state cannot exceed 100 characters.";
  }

  if (data.phone.length > 30) {
    return "Phone number cannot exceed 30 characters.";
  }

  if (data.email.length > 254) {
    return "Email address cannot exceed 254 characters.";
  }

  if (
    data.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
  ) {
    return "Please enter a valid email address.";
  }

  return null;
}

export async function submitSchoolRegistrationRequest(
  _previousState: SchoolRequestActionState,
  formData: FormData
): Promise<SchoolRequestActionState> {
  const schoolData = getFormData(formData);

  const validationError = validateSchoolRequest(schoolData);

  if (validationError) {
    return {
      success: false,
      message: validationError,
    };
  }

  try {
    const { supabase } = await requireStaff();

    const { data, error } = await supabase.rpc(
      "submit_school_registration_request",
      {
        p_name: schoolData.name,
        p_school_code: schoolData.schoolCode || null,
        p_contact_person: schoolData.contactPerson || null,
        p_address: schoolData.address || null,
        p_city: schoolData.city || null,
        p_state: schoolData.state || null,
        p_phone: schoolData.phone || null,
        p_email: schoolData.email || null,
      }
    );

    if (error) {
      console.error(
        "School registration request failed:",
        error.message
      );

      if (
        error.message.includes("Only active, accepted staff")
      ) {
        return {
          success: false,
          message:
            "Your account is not currently eligible to submit school registration requests. Please contact an administrator.",
        };
      }

      if (error.message.includes("Authentication is required")) {
        return {
          success: false,
          message:
            "Your session has expired. Please sign in again.",
        };
      }

      return {
        success: false,
        message:
          "Unable to submit your school registration request. Please try again.",
      };
    }

    if (!data || typeof data !== "string") {
      console.error(
        "School registration request returned an unexpected result."
      );

      return {
        success: false,
        message:
          "Your request could not be confirmed. Please refresh and check your request history before trying again.",
      };
    }

    revalidatePath("/staff");
    revalidatePath("/staff/school-registration");

    return {
      success: true,
      message:
        "Your school registration request has been submitted successfully. It is now awaiting Admin review.",
      requestId: data,
    };
  } catch (error) {
    console.error(
      "School registration request action failed:",
      error
    );

    return {
      success: false,
      message:
        "An unexpected error occurred while submitting your request. Please try again.",
    };
  }
}
