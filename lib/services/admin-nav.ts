import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import { countRows } from "@/lib/services/query-helpers";

export type AdminNavCounts = {
  websiteOrders: number;
  teamOrders: number;
  schoolRequests: number;
  /** Staff and agent orders the admin has not yet approved or rejected. */
  needApproval: number;
  /** Payments collected by staff that are waiting for the admin. */
  pendingCollections: number;
};

/**
 * Small "waiting for you" numbers shown beside menu items. Admin only.
 * A failed count is shown as 0, so the menu never stops the page loading.
 */
export async function getAdminNavCounts(): Promise<AdminNavCounts> {
  const { supabase } = await requireAdmin();

  const safe = (promise: Promise<number>) => promise.catch(() => 0);

  const [
    websiteOrders,
    teamOrders,
    schoolRequests,
    needApproval,
    pendingCollections,
  ] = await Promise.all([
    safe(countRows(supabase, "enquiries", { status: "Pending" })),
    safe(countRows(supabase, "sales_orders", { status: "Pending" })),
    safe(
      countRows(supabase, "school_registration_requests", {
        status: "pending",
      })
    ),
    safe(
      Promise.resolve(
        supabase
          .from("sales_orders")
          .select("id", { count: "exact", head: true })
          .eq("status", "Pending")
          .is("approved_at", null)
          .then(({ count, error }) => {
            if (error) throw new Error(error.message);
            return count ?? 0;
          })
      )
    ),
    safe(countRows(supabase, "payment_collections", { status: "pending" })),
  ]);

  return {
    websiteOrders,
    teamOrders,
    schoolRequests,
    needApproval,
    pendingCollections,
  };
}
