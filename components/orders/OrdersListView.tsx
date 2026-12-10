import Link from "next/link";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import type { SalesOrderSummary } from "@/lib/services/sales-orders";

export function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type OrdersListViewProps = {
  orders: SalesOrderSummary[];
  basePath: string;
  emptyMessage?: string;
};

/** Card list for staff and agents. Stacks cleanly on any screen width. */
export default function OrdersListView({
  orders,
  basePath,
  emptyMessage = "You have not created any orders yet.",
}: OrdersListViewProps) {
  if (orders.length === 0) {
    return (
      <Card>
        <p className="py-6 text-center text-sm text-gray-500">
          {emptyMessage}
        </p>
      </Card>
    );
  }

  return (
    <ul className="space-y-3">
      {orders.map((order) => (
        <li key={order.id}>
          <Link
            href={`${basePath}/orders/${order.id}`}
            className="block rounded-xl border border-gray-200 bg-white p-4 transition hover:border-green-600 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-green-700">
                  {order.order_reference}
                </p>
                <p className="mt-0.5 break-words text-sm text-gray-900">
                  {order.school_name}
                </p>
              </div>

              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={order.status} />
                {order.status === "Pending" && !order.approved_at && (
                  <span className="text-xs font-semibold text-amber-700">
                    Waiting for approval
                  </span>
                )}
                {order.status === "Cancelled" && order.rejection_reason && (
                  <span className="text-xs font-semibold text-red-700">
                    Not approved
                  </span>
                )}
              </div>
            </div>

            <p className="mt-3 text-sm text-gray-600">
              {order.total_books}{" "}
              {order.total_books === 1 ? "book" : "books"} ·{" "}
              {order.total_copies.toLocaleString()}{" "}
              {order.total_copies === 1 ? "copy" : "copies"} ·{" "}
              {formatDate(order.created_at)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
