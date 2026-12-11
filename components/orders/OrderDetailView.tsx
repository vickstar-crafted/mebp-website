import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import { formatDate } from "@/components/orders/OrdersListView";
import type { SalesOrderDetail } from "@/lib/services/sales-orders";

type OrderDetailViewProps = {
  order: SalesOrderDetail;
  /** Shown to the admin so they can see who recorded the order. */
  createdByName?: string;
};

export default function OrderDetailView({
  order,
  createdByName,
}: OrderDetailViewProps) {
  const details: { label: string; value: string }[] = [
    { label: "School / customer", value: order.school_name },
    { label: "Phone", value: order.phone ?? "Not provided" },
    { label: "Location", value: order.location ?? "Not provided" },
    { label: "Date", value: formatDate(order.created_at) },
  ];

  if (createdByName) {
    details.push({
      label: "Recorded by",
      value: `${createdByName} (${order.created_by_role})`,
    });
  }

  const teamView = !createdByName;
  const rejected = order.status === "Cancelled" && Boolean(order.rejection_reason);
  const waiting = order.status === "Pending" && !order.approved_at;

  return (
    <div className="space-y-6">
      {teamView && rejected && (
        <p role="status" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-800">
          <span className="font-semibold">The office did not approve this order.</span>{" "}
          Reason: {order.rejection_reason}
        </p>
      )}
      {teamView && waiting && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-base text-amber-900">
          <span className="font-semibold">Waiting for the office to approve this order.</span>{" "}
          {order.created_by_role === "staff"
            ? "You can record payments once it is approved."
            : "The office will record any payment once it is approved."}
        </p>
      )}
      {teamView && !waiting && !rejected && order.approved_at && order.status !== "Cancelled" && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-base text-green-800">
          <span className="font-semibold">Approved by the office.</span>
        </p>
      )}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-all text-xl font-bold text-gray-900 sm:text-2xl">
              {order.order_reference}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {order.total_books}{" "}
              {order.total_books === 1 ? "book" : "books"} ·{" "}
              {order.total_copies.toLocaleString()}{" "}
              {order.total_copies === 1 ? "copy" : "copies"}
            </p>
          </div>

          <StatusBadge status={order.status} />
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          {details.map((detail) => (
            <div key={detail.label}>
              <dt className="text-sm font-medium text-gray-500">
                {detail.label}
              </dt>
              <dd className="mt-1 break-words text-gray-900">
                {detail.value}
              </dd>
            </div>
          ))}
        </dl>

        {order.notes && (
          <div className="mt-6">
            <p className="text-sm font-medium text-gray-500">Notes</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-gray-900">
              {order.notes}
            </p>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="mb-4 text-lg font-semibold text-gray-900">Books</h3>

        <ul className="divide-y divide-gray-100">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-4 py-3"
            >
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-gray-900">
                  {item.title}
                </p>
                {item.category && (
                  <p className="text-xs text-gray-500">{item.category}</p>
                )}
              </div>

              <p className="shrink-0 text-sm font-semibold text-gray-900">
                × {item.quantity.toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
