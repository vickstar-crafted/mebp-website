"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase-admin";
import { shrinkCover } from "@/lib/covers";

export type ActionState = { success: boolean; message: string };

const MAX_COVER_BYTES = 5 * 1024 * 1024;
const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function toId(value: string) {
  return /^[1-9]\d{0,17}$/.test(value) ? Number(value) : null;
}

function fail(error: unknown, fallback: string): ActionState {
  return {
    success: false,
    message: error instanceof Error ? error.message : fallback,
  };
}

async function uploadCover(slug: string, file: File) {
  if (!COVER_TYPES.includes(file.type)) {
    throw new Error("The cover must be a JPEG, PNG or WebP image.");
  }
  if (file.size > MAX_COVER_BYTES) {
    throw new Error("The cover image must be smaller than 5 MB.");
  }
  // Shrink to a web-friendly size and always store as a JPEG.
  const bytes = await shrinkCover(new Uint8Array(await file.arrayBuffer()));
  const { error } = await createAdminClient()
    .storage.from("book-covers")
    .upload(`${slug}.jpg`, bytes, {
      contentType: "image/jpeg",
      upsert: true,
      cacheControl: "3600",
    });
  if (error) throw new Error(`Cover upload failed: ${error.message}`);
}

function bookFields(formData: FormData) {
  const title = text(formData, "title");
  const categoryId = toId(text(formData, "categoryId"));
  const displayRaw = text(formData, "displayOrder");
  const displayOrder = displayRaw === "" ? null : Number(displayRaw);

  if (title.length < 3 || title.length > 200) {
    throw new Error("Enter a book title between 3 and 200 characters.");
  }
  if (!categoryId) throw new Error("Choose a category.");
  if (
    displayOrder !== null &&
    (!Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 100000)
  ) {
    throw new Error("Display order must be a whole number.");
  }
  return {
    title,
    categoryId,
    description: text(formData, "description") || null,
    featured: formData.get("featured") === "on",
    displayOrder,
  };
}

export async function createBook(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  let newId: number;
  try {
    const { supabase } = await requireAdmin();
    const f = bookFields(formData);

    const { data, error } = await supabase.rpc("admin_create_book", {
      p_title: f.title,
      p_category_id: f.categoryId,
      p_description: f.description,
      p_featured: f.featured,
      p_display_order: f.displayOrder,
    });
    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : data;
    newId = row.book_id;

    const cover = formData.get("cover");
    if (cover instanceof File && cover.size > 0) {
      await uploadCover(row.book_slug, cover);
    }
  } catch (error) {
    return fail(error, "Unable to add the book.");
  }

  revalidatePath("/admin/books");
  revalidatePath("/books");
  redirect(`/admin/books/${newId}/edit?created=1`);
}

export async function updateBook(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    const { supabase } = await requireAdmin();
    const id = toId(text(formData, "bookId"));
    if (!id) throw new Error("Invalid book.");
    const f = bookFields(formData);

    const { error } = await supabase.rpc("admin_update_book", {
      p_book_id: id,
      p_title: f.title,
      p_category_id: f.categoryId,
      p_description: f.description,
      p_featured: f.featured,
      p_display_order: f.displayOrder,
    });
    if (error) throw new Error(error.message);

    const cover = formData.get("cover");
    if (cover instanceof File && cover.size > 0) {
      const slug = text(formData, "slug");
      if (!slug) throw new Error("This book has no slug, so a cover cannot be saved.");
      await uploadCover(slug, cover);
    }

    revalidatePath("/admin/books");
    revalidatePath("/books");
    return { success: true, message: "Book saved." };
  } catch (error) {
    return fail(error, "Unable to save the book.");
  }
}

export async function setAvailability(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = toId(text(formData, "bookId"));
  if (!id) return;
  const inStock = text(formData, "inStock") === "true";
  const { error } = await supabase.rpc("admin_set_book_availability", {
    p_book_id: id,
    p_in_stock: inStock,
  });
  if (error) console.error("Availability update failed:", error.message);
  revalidatePath("/admin/books");
  revalidatePath("/books");
}

export async function saveStock(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    const { supabase } = await requireAdmin();
    const id = toId(text(formData, "bookId"));
    const type = text(formData, "type");
    const qtyRaw = text(formData, "quantity");
    const reason = text(formData, "reason");
    if (!id) throw new Error("Invalid book.");
    if (type !== "count" && type !== "adjustment") throw new Error("Invalid stock action.");
    if (!/^\d{1,7}$/.test(qtyRaw)) throw new Error("Enter a whole number of copies.");

    const { error } = await supabase.rpc("admin_set_stock", {
      p_book_id: id,
      p_quantity: Number(qtyRaw),
      p_type: type,
      p_reason: reason || null,
    });
    if (error) throw new Error(error.message);

    const thr = text(formData, "threshold");
    if (/^\d{1,6}$/.test(thr)) {
      const { error: thrError } = await supabase.rpc("admin_set_stock_threshold", {
        p_book_id: id,
        p_threshold: Number(thr),
      });
      if (thrError) throw new Error(thrError.message);
    }

    revalidatePath("/admin/books");
    revalidatePath(`/admin/books/${id}/edit`);
    revalidatePath("/books");
    return { success: true, message: "Stock saved." };
  } catch (error) {
    return fail(error, "Unable to save the stock.");
  }
}

export async function deleteBook(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  let slug: string | null = null;
  try {
    const { supabase } = await requireAdmin();
    const id = toId(text(formData, "bookId"));
    if (!id) throw new Error("Invalid book.");
    if (text(formData, "confirm").toLowerCase() !== "delete") {
      throw new Error('Type "delete" to confirm.');
    }
    const { data, error } = await supabase.rpc("admin_delete_book", { p_book_id: id });
    if (error) throw new Error(error.message);
    slug = typeof data === "string" ? data : null;

    if (slug) {
      await createAdminClient().storage.from("book-covers").remove([`${slug}.jpg`]);
    }
  } catch (error) {
    return fail(error, "Unable to delete the book.");
  }
  revalidatePath("/admin/books");
  revalidatePath("/books");
  redirect("/admin/books");
}
