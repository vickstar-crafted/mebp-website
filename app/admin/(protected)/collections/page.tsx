import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import AdminCollectionCard from "@/components/collections/AdminCollectionCard";
import { getAdminCollections } from "@/lib/services/collections";

export default async function CollectionsPage() {
  const [pending, handled] = await Promise.all([
    getAdminCollections({ status: "pending" }),
    getAdminCollections({ limit: 15 }),
  ]);
  const recent = handled.filter((c) => c.status !== "pending");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments to Confirm"
        description="Money your staff say they collected from schools. It only counts once you confirm it."
      />

      <Card>
        <p className="text-base text-gray-700">
          When a staff member collects cash, a transfer or a cheque, they record it here. Check
          that you really received the money (in your hand or in the bank), then press
          &quot;Yes, I received this money&quot;. For a cheque, wait until it has cleared.
        </p>
      </Card>

      {pending.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-base text-gray-600">
            Nothing is waiting for you. All collected payments have been handled.
          </p>
        </Card>
      ) : (
        <ul className="space-y-4">
          {pending.map((c) => (
            <AdminCollectionCard key={c.id} collection={c} />
          ))}
        </ul>
      )}

      {recent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-gray-900">Recently handled</h2>
          <ul className="space-y-4">
            {recent.map((c) => (
              <AdminCollectionCard key={c.id} collection={c} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
