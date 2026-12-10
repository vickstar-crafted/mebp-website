import PageHeader from "@/components/ui/PageHeader";
import { getDiscountSettings } from "@/lib/services/discounts";
import { PersonDiscountForm, RoleDiscountForm } from "./DiscountForms";

export default async function DiscountsPage() {
  const { rules, people } = await getDiscountSettings();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        title="Discounts"
        description="Staff and agents never see these. The discount is applied when you prepare a receipt."
      />

      <section className="space-y-3">
        <h2 className="font-semibold">Default discount by role</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RoleDiscountForm role="staff" label="Staff" percent={rules.staff} />
          <RoleDiscountForm role="agent" label="Agent" percent={rules.agent} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Special rate for one person</h2>
        <p className="text-sm text-gray-600">
          Set a percentage to override the default for that person. Empty the field and save to go
          back to the default. Orders already receipted keep the discount they were issued with.
        </p>
        <div className="space-y-4">
          {people.map((p) => (
            <div key={p.id} className="rounded-xl border border-gray-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{p.full_name || p.email}</p>
                  <p className="text-xs capitalize text-gray-500">
                    {p.role}
                    {p.invitation_status === "pending" && " · invitation pending"}
                    {!p.is_active && " · inactive"}
                  </p>
                </div>
                <p className="text-sm text-gray-600">
                  Currently{" "}
                  <strong>
                    {p.override ? p.override.percent : p.role === "staff" ? rules.staff : rules.agent}%
                  </strong>
                  {p.override ? " (special)" : " (default)"}
                </p>
              </div>
              <PersonDiscountForm
                profileId={p.id}
                current={p.override?.percent ?? null}
                note={p.override?.note ?? ""}
              />
            </div>
          ))}
          {people.length === 0 && <p className="text-sm text-gray-500">No staff or agents yet.</p>}
        </div>
      </section>
    </div>
  );
}
