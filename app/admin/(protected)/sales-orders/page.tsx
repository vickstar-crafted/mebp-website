import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import StatusGuide from "@/components/ui/StatusGuide";
import Table, {
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/Table";
import { formatDate } from "@/components/orders/OrdersListView";
import { getAllSalesOrders } from "@/lib/services/sales-orders";

export default async function AdminSalesOrdersPage() {
  const orders = await getAllSalesOrders();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Agent Orders"
        description="Book orders recorded by your staff and agents."
      />

      <StatusGuide />

      {orders.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-gray-500">
            No orders have been recorded by staff or agents yet.
          </p>
        </Card>
      ) : (
        <>
          {/* Phones and small tablets: one card per order */}
          <ul className="space-y-3 md:hidden">
            {orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/admin/sales-orders/${order.id}`}
                  className="block rounded-xl border border-gray-200 bg-white p-4 transition hover:border-green-600"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-all font-semibold text-green-700">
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
                          Needs your approval
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-gray-600">
                    {order.created_by_name} ({order.created_by_role}) ·{" "}
                    {order.total_copies.toLocaleString()} copies ·{" "}
                    {formatDate(order.created_at)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          {/* Larger screens: table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow className="border-t-0 hover:bg-gray-100">
                  <TableHead>Reference</TableHead>
                  <TableHead>School / Customer</TableHead>
                  <TableHead>Recorded by</TableHead>
                  <TableHead className="text-center">Books</TableHead>
                  <TableHead className="text-center">Copies</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <Link
                        href={`/admin/sales-orders/${order.id}`}
                        className="font-medium text-green-700 hover:underline"
                      >
                        {order.order_reference}
                      </Link>
                    </TableCell>
                    <TableCell className="text-gray-900">
                      {order.school_name}
                    </TableCell>
                    <TableCell>
                      {order.created_by_name}{" "}
                      <span className="text-gray-400">
                        ({order.created_by_role})
                      </span>
                    </TableCell>
                    <TableCell className="text-center">
                      {order.total_books}
                    </TableCell>
                    <TableCell className="text-center">
                      {order.total_copies.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusBadge status={order.status} />
                      {order.status === "Pending" && !order.approved_at && (
                        <p className="mt-1 text-xs font-semibold text-amber-700">
                          Needs your approval
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{formatDate(order.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
