import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

function signatureMatches(rawBody: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  // The signature is calculated over the exact bytes Paystack sent.
  const rawBody = await request.text();
  if (!signatureMatches(rawBody, request.headers.get("x-paystack-signature"), secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: { event?: string; data?: { reference?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // Other events are acknowledged and ignored.
  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const reference = typeof event.data?.reference === "string" ? event.data.reference : "";
  if (!/^[A-Za-z0-9._-]{4,100}$/.test(reference)) {
    return NextResponse.json({ received: true });
  }

  // Never trust the webhook body for the money: ask Paystack directly.
  const verify = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store" }
  );
  if (!verify.ok) {
    // A non-2xx makes Paystack retry later.
    return NextResponse.json({ error: "Could not verify" }, { status: 502 });
  }

  const result = (await verify.json().catch(() => null)) as {
    status?: boolean;
    data?: {
      status?: string;
      amount?: number;
      currency?: string;
      paid_at?: string | null;
      channel?: string | null;
    };
  } | null;

  const data = result?.data;
  if (
    !result?.status ||
    data?.status !== "success" ||
    data.currency !== "NGN" ||
    typeof data.amount !== "number"
  ) {
    return NextResponse.json({ received: true });
  }

  const { error } = await createAdminClient().rpc("service_record_paystack_payment", {
    p_reference: reference,
    p_amount_kobo: data.amount,
    p_paid_at: data.paid_at ?? new Date().toISOString(),
    p_channel: data.channel ?? null,
  });

  if (error) {
    console.error("Recording Paystack payment failed:", error.message);
    return NextResponse.json({ error: "Could not record payment" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
