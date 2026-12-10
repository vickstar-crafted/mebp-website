import { requireAdmin } from "@/lib/admin-auth";

export async function getDiscountSettings() {
  const { supabase } = await requireAdmin();

  const [rules, people, overrides] = await Promise.all([
    supabase.from("discount_rules").select("role, default_percent"),
    supabase
      .from("profiles")
      .select("id, full_name, email, role, is_active, invitation_status")
      .in("role", ["staff", "agent"])
      .order("full_name", { ascending: true }),
    supabase.from("discount_overrides").select("profile_id, percent, note"),
  ]);

  if (rules.error) throw new Error(rules.error.message);
  if (people.error) throw new Error(people.error.message);
  if (overrides.error) throw new Error(overrides.error.message);

  const ruleMap = new Map(
    (rules.data ?? []).map((r) => [r.role as string, Number(r.default_percent)])
  );
  const overrideMap = new Map(
    (overrides.data ?? []).map((o) => [o.profile_id as string, o])
  );

  return {
    rules: {
      staff: ruleMap.get("staff") ?? 0,
      agent: ruleMap.get("agent") ?? 0,
    },
    people: (people.data ?? []).map((p) => {
      const o = overrideMap.get(p.id);
      return {
        ...p,
        override: o ? { percent: Number(o.percent), note: (o.note as string | null) ?? "" } : null,
      };
    }),
  };
}
