import Link from "next/link";
import { getOrderableBooks } from "@/lib/services/sales-orders";
import { getStaffDashboardData } from "@/lib/services/dashboard";
import NewOrderForm from "@/components/orders/NewOrderForm";

export default async function StaffNewOrderPage() {
  const [books, dashboard] = await Promise.all([
    getOrderableBooks("staff"),
    getStaffDashboardData(),
  ]);

  return (
    <section className="space-y-6">
      <div>
        <Link
          href="/staff/orders"
          className="inline-block text-sm font-medium text-green-700 hover:underline"
        >
          ← Back to My Orders
        </Link>
        <h2 className="mt-3 text-2xl font-bold text-gray-900">New Order</h2>
        <p className="mt-1 text-sm text-gray-600">
          Choose the books and quantities. The Admin team takes it from there.
        </p>
      </div>

      <NewOrderForm
        books={books}
        schoolSuggestions={dashboard.schools.map((school) => school.name)}
      />
    </section>
  );
}
