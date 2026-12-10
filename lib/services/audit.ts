import { requireAdmin } from "@/lib/admin-auth";

export const AUDIT_PAGE_SIZE = 50;

export type AuditFilters = {
  entity?: string;
  q?: string;
  from?: string; // YYYY-MM-DD, Nigerian time
  to?: string;
  page?: number;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeAuditFilters(raw: Record<string, string | undefined>): AuditFilters {
  const page = Number(raw.page);
  return {
    entity: raw.entity && /^[a-z_]{1,40}$/.test(raw.entity) ? raw.entity : undefined,
    q: raw.q ? raw.q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80) || undefined : undefined,
    from: raw.from && DATE.test(raw.from) ? raw.from : undefined,
    to: raw.to && DATE.test(raw.to) ? raw.to : undefined,
    page: Number.isInteger(page) && page > 0 && page < 10000 ? page : 1,
  };
}

async function build(filters: AuditFilters, from: number, to: number, count: boolean) {
  const { supabase } = await requireAdmin();
  let query = supabase
    .from("audit_logs")
    .select(
      "id, created_at, actor_label, action, entity_type, entity_id, summary, details",
      count ? { count: "exact" } : undefined
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (filters.entity) query = query.eq("entity_type", filters.entity);
  if (filters.q) {
    query = query.or(`summary.ilike.%${filters.q}%,actor_label.ilike.%${filters.q}%,action.ilike.%${filters.q}%`);
  }
  if (filters.from) query = query.gte("created_at", `${filters.from}T00:00:00+01:00`);
  if (filters.to) query = query.lte("created_at", `${filters.to}T23:59:59.999+01:00`);

  const { data, error, count: total } = await query;
  if (error) throw new Error(error.message);
  return { rows: data ?? [], total: total ?? 0 };
}

export async function getAuditPage(filters: AuditFilters) {
  const page = filters.page ?? 1;
  const from = (page - 1) * AUDIT_PAGE_SIZE;
  return build(filters, from, from + AUDIT_PAGE_SIZE - 1, true);
}

export async function getAuditForExport(filters: AuditFilters) {
  const { rows } = await build(filters, 0, 4999, false);
  return rows;
}

export async function getAuditEntityTypes() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("entity_type")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  return Array.from(new Set((data ?? []).map((r) => r.entity_type as string))).sort();
}
