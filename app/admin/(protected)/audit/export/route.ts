import type { NextRequest } from "next/server";
import { csvResponse, toCsv } from "@/lib/csv";
import { getAuditForExport, sanitizeAuditFilters } from "@/lib/services/audit";

export async function GET(request: NextRequest) {
  const raw = Object.fromEntries(request.nextUrl.searchParams.entries());
  const rows = await getAuditForExport(sanitizeAuditFilters(raw));

  const csv = toCsv(
    ["When (Lagos)", "By", "Action", "Area", "Record", "Summary"],
    rows.map((r) => [
      new Date(r.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }),
      r.actor_label,
      r.action,
      r.entity_type,
      r.entity_id,
      r.summary,
    ])
  );
  return csvResponse(csv, "mebp-audit-log.csv");
}
