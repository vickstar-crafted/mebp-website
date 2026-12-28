import "server-only";

import { requireAdmin } from "@/lib/admin-auth";
import { countRows } from "@/lib/services/query-helpers";
import { countCounterAttention } from "@/lib/services/admin-offline-invoices";

export type AdminNavCounts = {
  websiteOrders: number;
  teamOrders: number;
  schoolRequests: number;
  /** Staff and agent orders the admin has not yet approved or rejected. */
  needApproval: number;
  /** Payments collected by staff that are waiting for the admin. */
  pendingCollections: number;
  /** Counter invoices from the offline desk that need a decision. */
  counterAttention: number;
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
    counterAttention,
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
    safe(countCounterAttention()),
  ]);

  return {
    websiteOrders,
    teamOrders,
    schoolRequests,
    needApproval,
    pendingCollections,
    counterAttention,
  };
}
