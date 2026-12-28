import { apiRequireClerk, jsonNoStore, rpcFailure } from "@/lib/clerk-desk/api-auth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 700_000;

/**
 * Receives the day's counter invoices and print counts. The database checks
 * every number, price and total again; nothing here is trusted.
 */
export async function POST(request: Request) {
  const auth = await apiRequireClerk(request);
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

  const text = await request.text();
  if (text.length > MAX_BYTES) {
    return jsonNoStore({ ok: false, code: "other", message: "Too much was sent at once." }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonNoStore({ ok: false, code: "other", message: "The data sent was not valid." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonNoStore({ ok: false, code: "other", message: "The data sent was not valid." }, 400);
  }

  const { expected_clerk_id: expected, payload } = body as {
    expected_clerk_id?: unknown;
    payload?: unknown;
  };

  // The work on this computer belongs to one clerk. Never send it under another login.
  if (typeof expected !== "string" || expected !== user.id) {
    return jsonNoStore(
      {
        ok: false,
        code: "wrong_user",
        message: "This work belongs to a different person. That person must sign in and send it.",
      },
      409
    );
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonNoStore({ ok: false, code: "other", message: "The data sent was not valid." }, 400);
  }

  const { data, error } = await supabase.rpc("clerk_offline_sync", { p_payload: payload });
  if (error) return rpcFailure(error);

  return jsonNoStore({ ok: true, result: data });
}
