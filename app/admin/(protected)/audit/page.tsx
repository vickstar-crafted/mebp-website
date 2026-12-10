import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import {
  AUDIT_PAGE_SIZE,
  getAuditEntityTypes,
  getAuditPage,
  sanitizeAuditFilters,
} from "@/lib/services/audit";

const ENTITY_LABEL: Record<string, string> = {
  books: "Books",
  profiles: "Users",
  enquiries: "Website orders",
  sales_orders: "Staff & agent orders",
  agent_schools: "Agent schools",
  discount_rules: "Discount defaults",
  discount_overrides: "Special discounts",
  receipts: "Receipts",
  payments: "Payments",
  payment_links: "Payment links",
  payment_collections: "Payments collected by staff",
};

const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filters = sanitizeAuditFilters(await searchParams);
  const [{ rows, total }, entities] = await Promise.all([
    getAuditPage(filters),
    getAuditEntityTypes(),
  ]);

  const page = filters.page ?? 1;
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  const params = new URLSearchParams();
  if (filters.entity) params.set("entity", filters.entity);
  if (filters.q) params.set("q", filters.q);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  const base = params.toString();
  const link = (p: number) => `/admin/audit?${base ? `${base}&` : ""}page=${p}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity History"
        description="A permanent record of who changed what. Entries cannot be edited or deleted."
      />

      <form className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <select name="entity" defaultValue={filters.entity ?? ""} className={field}>
          <option value="">Everything</option>
          {entities.map((e) => (
            <option key={e} value={e}>{ENTITY_LABEL[e] ?? e}</option>
          ))}
        </select>
        <input name="q" defaultValue={filters.q ?? ""} placeholder="Search" className={field} />
        <input type="date" name="from" defaultValue={filters.from ?? ""} className={field} aria-label="From date" />
        <input type="date" name="to" defaultValue={filters.to ?? ""} className={field} aria-label="To date" />
        <div className="flex gap-2">
          <button type="submit" className="flex-1 rounded-lg bg-green-700 px-4 py-3 text-sm font-semibold text-white hover:bg-green-800 sm:py-2">
            Filter
          </button>
          <Link href={`/admin/audit/export${base ? `?${base}` : ""}`}
            className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 sm:py-2">
            CSV
          </Link>
        </div>
      </form>

      <p className="text-sm text-gray-500">{total} entries</p>

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span>
                {new Date(r.created_at).toLocaleString("en-NG", {
                  timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
                  hour: "numeric", minute: "2-digit", hour12: true,
                })}
              </span>
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5">
                {ENTITY_LABEL[r.entity_type] ?? r.entity_type}
              </span>
            </div>
            <p className="mt-2 text-sm font-medium text-gray-900">{r.summary}</p>
            <p className="mt-1 text-xs text-gray-500">By {r.actor_label}</p>
            {r.details && (
              <details className="mt-2 text-xs text-gray-600">
                <summary className="cursor-pointer font-medium text-green-700">Details</summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-50 p-3">
                  {JSON.stringify(r.details, null, 2)}
                </pre>
              </details>
            )}
          </div>
        ))}
        {rows.length === 0 && (
          <p className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
            No entries match.
          </p>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link href={link(page - 1)} className="font-medium text-green-700">← Newer</Link> : <span />}
          <span className="text-gray-500">Page {page} of {pages}</span>
          {page < pages ? <Link href={link(page + 1)} className="font-medium text-green-700">Older →</Link> : <span />}
        </div>
      )}
    </div>
  );
}
