import "server-only";

import { requireAdmin } from "@/lib/admin-auth";

const PAGE_SIZE = 1000;

export type SupabaseLike = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

/**
 * PostgREST returns at most 1000 rows per request, so large tables are read
 * in pages to keep totals accurate.
 */
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(error.message);
    }

    rows.push(...(data ?? []));

    if (!data || data.length < PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

export async function countRows(
  supabase: SupabaseLike,
  table: string,
  filters: Record<string, string | boolean> = {}
) {
  let query = supabase
    .from(table)
    .select("id", { count: "exact", head: true });

  for (const [column, value] of Object.entries(filters)) {
    query = query.eq(column, value);
  }

  const { count, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}
