"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";

export type ReceiptActionState = { success: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function fail(error: unknown, fallback: string): ReceiptActionState {
  return {
    success: false,
    message: error instanceof Error ? error.message : fallback,
  };
}

function receiptId(formData: FormData) {
  const id = text(formData, "receiptId");
  if (!UUID.test(id)) throw new Error("Invalid receipt.");
  return id;
}

function refresh(id: string) {
  revalidatePath(`/admin/receipts/${id}`);
  revalidatePath("/admin/orders", "layout");
  revalidatePath("/admin/sales-orders", "layout");
  revalidatePath("/admin");
}

export async function createReceiptDraft(formData: FormData) {
  const source = text(formData, "source");
  const orderId = text(formData, "orderId");
  let id: string;

  try {
    if (source !== "website" && source !== "team") throw new Error("Invalid order.");
    const { supabase } = await requireAdmin();
    const { data, error } = await supabase.rpc("admin_create_receipt_draft", {
      p_order_source: source,
      p_order_id: orderId,
    });
    if (error) throw new Error(error.message);
    id = String(data);
  } catch (error) {
    // Show the reason on the order page without leaking internals.
    const message = error instanceof Error ? error.message : "Unable to start a receipt.";
    const back = source === "website" ? `/admin/orders/${orderId}` : `/admin/sales-orders/${orderId}`;
    redirect(`${back}?receiptError=${encodeURIComponent(message.slice(0, 200))}`);
  }

  redirect(`/admin/receipts/${id}`);
}

export async function saveReceiptDraft(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const { supabase } = await requireAdmin();

    const lineIds = formData.getAll("lineId").map(String);
    const quantities = formData.getAll("quantity").map(String);
    const prices = formData.getAll("price").map(String);
    if (lineIds.length !== quantities.length || lineIds.length !== prices.length) {
      throw new Error("The book list is incomplete. Reload the page and try again.");
    }

    const lines = lineIds.map((lineId, i) => {
      if (!/^\d+$/.test(lineId)) throw new Error("Invalid book on the receipt.");
      if (!/^\d{1,7}$/.test(quantities[i].trim())) {
        throw new Error("Quantities must be whole numbers.");
      }
      if (!/^\d{1,12}(\.\d{1,2})?$/.test(prices[i].trim())) {
        throw new Error("Prices must be numbers with at most two decimals.");
      }
      return {
        line_id: Number(lineId),
        quantity_supplied: Number(quantities[i].trim()),
        unit_price: prices[i].trim(),
      };
    });

    const percent = text(formData, "discountPercent");
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(percent)) {
      throw new Error("Enter the discount as a percentage, for example 20.");
    }

    const { error } = await supabase.rpc("admin_update_receipt_draft", {
      p_receipt_id: id,
      p_discount_percent: Number(percent),
      p_discount_reason: text(formData, "discountReason") || null,
      p_notes: text(formData, "notes") || null,
      p_lines: lines,
    });
    if (error) throw new Error(error.message);

    refresh(id);
    return { success: true, message: "Draft saved." };
  } catch (error) {
    return fail(error, "Unable to save the draft.");
  }
}

export async function issueReceipt(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const { supabase } = await requireAdmin();
    const { error } = await supabase.rpc("admin_issue_receipt", { p_receipt_id: id });
    if (error) throw new Error(error.message);
    refresh(id);
    return { success: true, message: "Receipt issued." };
  } catch (error) {
    return fail(error, "Unable to issue the receipt.");
  }
}

export async function discardReceiptDraft(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = receiptId(formData);
  const { data } = await supabase
    .from("receipts")
    .select("order_source, enquiry_id, sales_order_id")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase.rpc("admin_discard_receipt_draft", { p_receipt_id: id });
  if (error) throw new Error(error.message);

  revalidatePath("/admin", "layout");
  if (data?.order_source === "website") redirect(`/admin/orders/${data.enquiry_id}`);
  if (data?.sales_order_id) redirect(`/admin/sales-orders/${data.sales_order_id}`);
  redirect("/admin");
}

export async function voidReceipt(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const { supabase } = await requireAdmin();
    const { error } = await supabase.rpc("admin_void_receipt", {
      p_receipt_id: id,
      p_reason: text(formData, "reason"),
    });
    if (error) throw new Error(error.message);
    refresh(id);
    return { success: true, message: "Receipt voided." };
  } catch (error) {
    return fail(error, "Unable to void the receipt.");
  }
}

export async function recordPayment(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const { supabase } = await requireAdmin();

    const amount = text(formData, "amount").replace(/,/g, "");
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      throw new Error("Enter the amount received, for example 15000.");
    }

    const dateRaw = text(formData, "receivedOn");
    let receivedAt: string | null = null;
    if (dateRaw) {
      // The admin picks a calendar date in Nigerian time.
      const parsed = new Date(`${dateRaw}T12:00:00+01:00`);
      if (Number.isNaN(parsed.getTime())) throw new Error("Enter a valid date.");
      receivedAt = parsed.toISOString();
    }

    const { error } = await supabase.rpc("admin_record_payment", {
      p_receipt_id: id,
      p_amount: Number(amount),
      p_method: text(formData, "method"),
      p_reference: text(formData, "reference") || null,
      p_note: text(formData, "note") || null,
      p_received_at: receivedAt,
    });
    if (error) throw new Error(error.message);

    refresh(id);
    return { success: true, message: "Payment recorded." };
  } catch (error) {
    return fail(error, "Unable to record the payment.");
  }
}

export async function reversePayment(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const paymentId = text(formData, "paymentId");
    if (!UUID.test(paymentId)) throw new Error("Invalid payment.");
    const { supabase } = await requireAdmin();
    const { error } = await supabase.rpc("admin_reverse_payment", {
      p_payment_id: paymentId,
      p_reason: text(formData, "reason"),
    });
    if (error) throw new Error(error.message);
    refresh(id);
    return { success: true, message: "Payment reversed." };
  } catch (error) {
    return fail(error, "Unable to reverse the payment.");
  }
}

export async function createPaymentLink(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  try {
    const id = receiptId(formData);
    const { supabase } = await requireAdmin();

    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      throw new Error(
        "Online payment is not set up yet. Add PAYSTACK_SECRET_KEY to the server settings."
      );
    }

    const email = text(formData, "email");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
      throw new Error("Enter the customer's email address. Paystack needs it to send the receipt.");
    }

    const amountRaw = text(formData, "amount").replace(/,/g, "");
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(amountRaw) || Number(amountRaw) <= 0) {
      throw new Error("Enter the amount for the payment link.");
    }
    const amount = Number(amountRaw);

    const { data: receipt, error: receiptError } = await supabase
      .from("receipts")
      .select("receipt_number, status, total")
      .eq("id", id)
      .maybeSingle();
    if (receiptError) throw new Error(receiptError.message);
    if (!receipt || receipt.status !== "issued") {
      throw new Error("Payment links can only be made for issued receipts.");
    }

    const reference = `MEBP-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;

    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.mebpbooks.com").replace(/\/$/, "");

    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: Math.round(amount * 100),
        currency: "NGN",
        reference,
        channels: ["bank_transfer", "card"],
        callback_url: `${site}/payment-received`,
        metadata: { receipt_number: receipt.receipt_number },
      }),
      cache: "no-store",
    });

    const body = (await response.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; access_code?: string };
    } | null;

    if (!response.ok || !body?.status || !body.data?.authorization_url) {
      console.error("Paystack initialize failed:", response.status, body?.message);
      throw new Error(`Paystack could not create the link${body?.message ? `: ${body.message}` : "."}`);
    }

    const { error } = await supabase.rpc("admin_register_payment_link", {
      p_receipt_id: id,
      p_reference: reference,
      p_amount: amount,
      p_email: email,
      p_url: body.data.authorization_url,
      p_access_code: body.data.access_code ?? null,
    });
    if (error) throw new Error(error.message);

    refresh(id);
    return { success: true, message: "Payment link created. Copy it below and send it to the customer." };
  } catch (error) {
    return fail(error, "Unable to create the payment link.");
  }
}

export async function setReceiptDueDate(
  _prev: ReceiptActionState,
  formData: FormData
): Promise<ReceiptActionState> {
  const { supabase } = await requireAdmin();

  try {
    const id = receiptId(formData);
    const raw = text(formData, "dueDate");
    if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      throw new Error("Enter a valid date.");
    }

    const { error } = await supabase.rpc("admin_set_receipt_due_date", {
      p_receipt_id: id,
      p_due: raw || null,
    });
    if (error) throw new Error(error.message);

    refresh(id);
    revalidatePath("/admin/debtors");
    return { success: true, message: raw ? "Due date saved." : "Due date cleared." };
  } catch (error) {
    return fail(error, "Unable to save the due date.");
  }
}
