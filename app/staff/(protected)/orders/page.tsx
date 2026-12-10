import Link from "next/link";
import { getMyOrders } from "@/lib/services/sales-orders";
import StatusGuide from "@/components/ui/StatusGuide";
import OrdersListView from "@/components/orders/OrdersListView";

export default async function StaffOrdersPage() {
  const orders = await getMyOrders("staff");

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Orders</h1>
          <p className="mt-1 text-sm text-gray-600">
            Orders you have recorded. The Admin team handles everything after
            an order is submitted.
          </p>
        </div>

        <Link
          href="/staff/orders/new"
          className="inline-flex min-h-11 items-center rounded-lg bg-green-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-800"
        >
          + New Order
        </Link>
      </div>

      <StatusGuide variant="team" />

      <OrdersListView orders={orders} basePath="/staff" />
    </section>
  );
}
