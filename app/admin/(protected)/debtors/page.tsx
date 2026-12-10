import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import { formatNaira } from "@/lib/company";
import { getDebtors } from "@/lib/services/collections";

function when(value: string | null) {
  if (!value) return "Not set";
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const SOURCE: Record<string, string> = {
  website: "Website",
  team: "Staff / agent",
  both: "Website and team",
};

export default async function DebtorsPage() {
  const debtors = await getDebtors();
  const owed = debtors.reduce((sum, d) => sum + Number(d.balance_owed), 0);
  const overdue = debtors.reduce((sum, d) => sum + Number(d.overdue_amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Who Owes Us"
        description="Schools and customers with an unpaid balance on a receipt you have issued."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total owed" value={formatNaira(owed)} />
        <StatCard label="Past the due date" value={formatNaira(overdue)} />
        <StatCard label="Schools and customers" value={String(debtors.length)} />
      </div>

      {debtors.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-base text-gray-600">
            Nobody owes you anything right now. Every issued receipt is paid in full.
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {debtors.map((d) => {
            const isOverdue = Number(d.overdue_amount) > 0;
            return (
              <li
                key={`${d.debtor_name}-${d.debtor_source}`}
                className={`rounded-xl border bg-white p-4 sm:p-5 ${
                  isOverdue ? "border-red-300" : "border-gray-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-lg font-semibold text-gray-900">
                      {d.debtor_name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {SOURCE[d.debtor_source] ?? d.debtor_source} · {d.receipts_count}{" "}
                      {d.receipts_count === 1 ? "receipt" : "receipts"}
                    </p>
                  </div>
                  <p className="text-xl font-bold text-red-700">{formatNaira(d.balance_owed)}</p>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-gray-500">Billed</dt>
                    <dd className="font-medium text-gray-900">{formatNaira(d.total_billed)}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Paid so far</dt>
                    <dd className="font-medium text-gray-900">{formatNaira(d.total_paid)}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Oldest receipt</dt>
                    <dd className="font-medium text-gray-900">{when(d.oldest_issued_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Next due date</dt>
                    <dd className={`font-medium ${isOverdue ? "text-red-700" : "text-gray-900"}`}>
                      {when(d.next_due_date)}
                      {isOverdue && " (late)"}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-sm text-gray-500">
        To set a due date, open the receipt and use &quot;Payment due date&quot;. A due date is
        optional.
      </p>
    </div>
  );
}
