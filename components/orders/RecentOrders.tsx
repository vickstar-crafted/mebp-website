import Link from "next/link";
import Card from "@/components/ui/Card";
import OrdersListView from "@/components/orders/OrdersListView";
import type { SalesOrderSummary } from "@/lib/services/sales-orders";

type RecentOrdersProps = {
  orders: SalesOrderSummary[];
  basePath: string;
};

export default function RecentOrders({ orders, basePath }: RecentOrdersProps) {
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h3 className="text-lg font-semibold">Recent Orders</h3>
        {orders.length > 0 && (
          <Link
            href={`${basePath}/orders`}
            className="text-sm font-medium text-green-700 hover:underline"
          >
            View all
          </Link>
        )}
      </div>

      {orders.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-gray-500">
            You have not created any orders yet.
          </p>
        </Card>
      ) : (
        <OrdersListView orders={orders} basePath={basePath} />
      )}
    </div>
  );
}
