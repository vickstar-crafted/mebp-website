import Link from "next/link";
import { notFound } from "next/navigation";
import { getSalesOrderForAdmin } from "@/lib/services/sales-orders";
import OrderDetailView from "@/components/orders/OrderDetailView";
import SalesOrderStatusEditor from "./SalesOrderStatusEditor";
import OrderReceipts from "@/components/receipts/OrderReceipts";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ receiptError?: string }>;
};

export default async function AdminSalesOrderPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { receiptError } = await searchParams;
  const order = await getSalesOrderForAdmin(id);

  if (!order) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Link
        href="/admin/sales-orders"
        className="inline-block text-sm font-medium text-green-700 hover:underline"
      >
        ← Back to Staff &amp; Agent Orders
      </Link>

      <OrderDetailView order={order} createdByName={order.created_by_name} />

      <OrderReceipts source="team" orderId={order.id} error={receiptError} />

      <SalesOrderStatusEditor orderId={order.id} currentStatus={order.status} />
    </div>
  );
}
