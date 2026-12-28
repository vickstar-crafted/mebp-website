import { apiRequireClerk, jsonNoStore, rpcFailure } from "@/lib/clerk-desk/api-auth";

export const dynamic = "force-dynamic";

/** The clerk's day: new invoice numbers, the book list and recent office invoices. */
export async function POST(request: Request) {
  const auth = await apiRequireClerk(request);
  if ("error" in auth) return auth.error;
  const { supabase, user, profile } = auth;

  const { data, error } = await supabase.rpc("clerk_offline_pack");
  if (error) return rpcFailure(error);

  return jsonNoStore({
    ok: true,
    pack: data,
    clerk: { id: user.id, name: profile.full_name || profile.email || "" },
  });
}
