
"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";

export type BookPriceActionState = {
  success: boolean;
  message: string;
};

export async function setBookPrice(
  _previousState: BookPriceActionState,
  formData: FormData
): Promise<BookPriceActionState> {
  const bookIdValue = String(formData.get("bookId") ?? "").trim();
  const priceValue = String(formData.get("price") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  const bookId = Number(bookIdValue);

  if (
    !/^[1-9]\d*$/.test(bookIdValue) ||
    !Number.isSafeInteger(bookId) ||
    bookId <= 0
  ) {
    return {
      success: false,
      message: "Invalid book selection.",
    };
  }

  if (
    !/^\d+(\.\d{1,2})?$/.test(priceValue) ||
    Number(priceValue) <= 0 ||
    Number(priceValue) > 999999999999.99
  ) {
    return {
      success: false,
      message: "Enter a valid price with no more than two decimal places.",
    };
  }

  if (reason.length < 3 || reason.length > 500) {
    return {
      success: false,
      message: "Provide a change reason between 3 and 500 characters.",
    };
  }

  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase.rpc("admin_set_book_price", {
      p_book_id: bookId,
      p_new_price: Number(priceValue),
      p_change_reason: reason,
    });

    if (error) {
      console.error("Book price update failed:", error.message);

      return {
        success: false,
        message: error.message,
      };
    }

    revalidatePath("/admin/books");

    return {
      success: true,
      message: "Book standard price saved successfully.",
    };
  } catch (error) {
    console.error("Book price action failed:", error);

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save the book price. Please try again.",
    };
  }
}
