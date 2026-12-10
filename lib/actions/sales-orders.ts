"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getOrderingUser } from "@/lib/services/sales-orders";

export type CreateOrderState = {
  success: boolean;
  message: string;
};

type SubmittedItem = { id: number; quantity: number };

function parseItems(raw: string): SubmittedItem[] | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  const items: SubmittedItem[] = [];

  for (const entry of parsed) {
    const id = Number((entry as { id?: unknown })?.id);
    const quantity = Number((entry as { quantity?: unknown })?.quantity);

    if (
      !Number.isInteger(id) ||
      id < 1 ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100000
    ) {
      return null;
    }

    items.push({ id, quantity });
  }

  return items;
}

export async function createSalesOrderAction(
  _previousState: CreateOrderState,
  formData: FormData
): Promise<CreateOrderState> {
  const schoolName = String(formData.get("schoolName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const items = parseItems(String(formData.get("items") ?? "[]"));

  if (schoolName.length < 2 || schoolName.length > 200) {
    return {
      success: false,
      message: "Enter the school or customer name (2 to 200 characters).",
    };
  }

  if (phone.length > 30) {
    return { success: false, message: "Phone number is too long." };
  }

  if (location.length > 200) {
    return { success: false, message: "Location is too long." };
  }

  if (notes.length > 1000) {
    return {
      success: false,
      message: "Notes cannot exceed 1000 characters.",
    };
  }

  if (!items || items.length === 0) {
    return {
      success: false,
      message: "Add at least one book, with a quantity, to the order.",
    };
  }

  const ordering = await getOrderingUser();

  if (!ordering) {
    return {
      success: false,
      message: "Your session has expired. Please sign in again.",
    };
  }

  const { data, error } = await ordering.supabase
    .rpc("create_sales_order", {
      p_school_name: schoolName,
      p_phone: phone || null,
      p_location: location || null,
      p_notes: notes || null,
      p_items: items,
    })
    .single();

  if (error || !data) {
    console.error("Order creation failed:", error?.message);

    const known = [
      "out of stock",
      "no longer exists",
      "more than 200",
      "Quantity must be",
    ].find((text) => error?.message.includes(text));

    return {
      success: false,
      message: known
        ? error!.message
        : "Unable to save your order. Please try again.",
    };
  }

  const created = data as { id: string; order_reference: string };
  const basePath = ordering.role === "staff" ? "/staff" : "/agent";

  revalidatePath(basePath);
  revalidatePath(`${basePath}/orders`);

  // redirect() must run outside try/catch.
  redirect(`${basePath}/orders/${created.id}?created=1`);
}
