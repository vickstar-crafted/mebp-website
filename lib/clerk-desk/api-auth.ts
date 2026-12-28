import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";

export function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * A request must come from the desk page on this same site. The custom header
 * cannot be added by another website without the browser asking us first.
 */
function isFromThisSite(request: Request) {
  if (request.headers.get("x-mebp-desk") !== "1") return false;
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Route handlers are not protected by layouts, so each one checks for itself:
 * same site, signed in, and an active, accepted invoice clerk.
 */
export async function apiRequireClerk(request: Request) {
  if (!isFromThisSite(request)) {
    return {
      error: jsonNoStore({ ok: false, code: "other", message: "This request was not allowed." }, 403),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return {
      error: jsonNoStore(
        { ok: false, code: "auth", message: "Please sign in again. Your work stays safe on this computer." },
        401
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, invitation_status")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return {
      error: jsonNoStore({ ok: false, code: "other", message: "Could not check your account. Try again." }, 500),
    };
  }
  if (
    !profile ||
    profile.is_active !== true ||
    profile.invitation_status !== "accepted" ||
    profile.role !== "clerk"
  ) {
    return {
      error: jsonNoStore({ ok: false, code: "other", message: "This account is not an invoice clerk." }, 403),
    };
  }

  return { supabase, user, profile };
}

/** Our database functions raise short, friendly messages (code P0001). Others stay private. */
export function rpcFailure(error: { code?: string; message: string }) {
  if (error.code === "P0001") {
    return jsonNoStore({ ok: false, code: "other", message: error.message }, 400);
  }
  if (error.code === "42501") {
    return jsonNoStore({ ok: false, code: "other", message: "This account is not allowed to do that." }, 403);
  }
  console.error("clerk desk rpc failed:", error.code, error.message);
  return jsonNoStore(
    { ok: false, code: "other", message: "The office could not do this just now. Try again in a few minutes." },
    500
  );
}
