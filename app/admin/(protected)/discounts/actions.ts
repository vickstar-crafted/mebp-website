"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type DiscountActionState = { success: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function saveRoleDiscount(
  _prev: DiscountActionState,
  formData: FormData
): Promise<DiscountActionState> {
  try {
    const { supabase } = await requireAdmin();
    const role = text(formData, "role");
    const percent = text(formData, "percent");
    if (role !== "staff" && role !== "agent") throw new Error("Invalid role.");
    if (!PERCENT.test(percent) || Number(percent) > 100) {
      throw new Error("Enter a percentage between 0 and 100.");
    }
    const { error } = await supabase.rpc("admin_set_discount_rule", {
      p_role: role,
      p_percent: Number(percent),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/admin/discounts");
    return { success: true, message: "Saved." };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Unable to save." };
  }
}

export async function savePersonDiscount(
  _prev: DiscountActionState,
  formData: FormData
): Promise<DiscountActionState> {
  try {
    const { supabase } = await requireAdmin();
    const profileId = text(formData, "profileId");
    const percent = text(formData, "percent");
    if (!UUID.test(profileId)) throw new Error("Invalid person.");

    // An empty percentage clears the override and falls back to the role default.
    const clearing = percent === "";
    if (!clearing && (!PERCENT.test(percent) || Number(percent) > 100)) {
      throw new Error("Enter a percentage between 0 and 100, or leave it empty.");
    }
    const note = text(formData, "note");
    if (!clearing && note.length < 3) {
      throw new Error("Add a short reason for this special discount.");
    }

    const { error } = await supabase.rpc("admin_set_discount_override", {
      p_profile_id: profileId,
      p_percent: clearing ? null : Number(percent),
      p_note: clearing ? null : note,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/admin/discounts");
    return { success: true, message: clearing ? "Back to the default." : "Saved." };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Unable to save." };
  }
}
