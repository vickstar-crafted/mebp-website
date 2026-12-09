
import { requireRole } from "@/lib/portal-auth";

export async function requireAdmin() {
  return requireRole("admin");
}
